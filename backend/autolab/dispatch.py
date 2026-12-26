"""API side of task delivery. PostgreSQL commits always precede publication."""

import asyncio
import logging

from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from autolab.broker import Broker, connect, generation
from autolab.config import Settings
from autolab.db.models import Model, Task
from autolab.db.models.enums import TaskStatus
from autolab.recovery import recover_tasks

log = logging.getLogger(__name__)
REPAIR_INTERVAL = 60


class Dispatcher:
    def __init__(self):
        self.changes: asyncio.Queue[tuple[int, TaskStatus]] = asyncio.Queue(maxsize=1024)

    def committed(self, task: Task) -> None:
        # Never block an HTTP response on broker availability.
        try:
            self.changes.put_nowait((task.id, task.status))
        except asyncio.QueueFull:
            log.warning("dispatch backlog full, reconciliation will check task %s", task.id)

    async def publish_queued(
        self,
        sessions: async_sessionmaker,
        broker: Broker,
        settings: Settings,
        task_id: int | None = None,
    ) -> None:
        query = (
            select(Task.id, Task.started_at, Model.provider_id)
            .join(Model, Model.id == Task.model_id)
            .where(Task.status == TaskStatus.QUEUED)
            .order_by(Task.created_at, Task.id)
        )
        if task_id is not None:
            query = query.where(Task.id == task_id)
        async with sessions() as db:
            rows = (await db.execute(query)).all()
        for job_id, started_at, provider in rows:
            pool = settings.provider_pools.get(provider, "default")
            if await broker.enqueue(pool, job_id, started_at):
                log.info("task %s dispatched to %s", job_id, pool)
                await broker.event(job_id, TaskStatus.QUEUED, pool=pool, run=generation(started_at))

    async def serve(self, sessions: async_sessionmaker, broker: Broker, settings: Settings) -> None:
        loop = asyncio.get_running_loop()
        repair_at = 0.0
        while True:
            if loop.time() >= repair_at:
                async with sessions() as db:
                    count = await recover_tasks(db)
                if count:
                    log.warning("recovered %s interrupted tasks", count)
                await self.publish_queued(sessions, broker, settings)
                repair_at = loop.time() + REPAIR_INTERVAL
            try:
                task_id, status = await asyncio.wait_for(
                    self.changes.get(), repair_at - loop.time()
                )
            except TimeoutError:
                continue
            if status == TaskStatus.QUEUED:
                await self.publish_queued(sessions, broker, settings, task_id)
            else:
                await broker.event(task_id, status)

    async def run(self, sessions: async_sessionmaker, settings: Settings) -> None:
        while True:
            try:
                async with connect(settings) as broker:
                    await broker.provision(settings.pool_limits)
                    await self.serve(sessions, broker, settings)
            except Exception:
                log.exception("dispatch interrupted, retrying in 3 seconds")
                await asyncio.sleep(3)
