"""Pull one JetStream delivery per free worker. PostgreSQL owns task state."""

import asyncio
import logging
from pathlib import Path

import httpx
import nats
from nats.aio.msg import Msg
from sqlalchemy import delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from autolab.broker import Broker, connect, generation
from autolab.config import Settings
from autolab.control.llm_manager import LlmManager, SessionFactory
from autolab.control.operations import Monitor
from autolab.control.remote import Disconnected
from autolab.control.runner import TaskRunner, now
from autolab.control.scheduler import Lease, Registry
from autolab.control.sync import sync_pipelines
from autolab.db.models import LogDeletion, Model, ModelProvider, Task
from autolab.db.models.enums import TaskStatus
from autolab.dispatch import Dispatcher
from autolab.logstore import LogStore
from autolab.recovery import recover_tasks
from autolab_engine.gateway import Adapter
from autolab_engine.web import Resolver, resolve

log = logging.getLogger("autolab.control")


async def claim_next_task(db: AsyncSession, guard: AsyncSession | None = None) -> int | None:
    """Take the oldest queued task, in one transaction.

    FOR UPDATE SKIP LOCKED: a row another worker has locked is skipped,
    so two workers never take the same task. Uses the partial index
    tasks_active_status_idx.
    """
    task_id = await db.scalar(
        select(Task.id)
        .where(Task.status == TaskStatus.QUEUED)
        .order_by(Task.created_at, Task.id)
        .limit(1)
        .with_for_update(skip_locked=True)
    )
    if task_id is not None:
        # Acquire before publishing running status. The separate transaction
        # keeps ownership across the runner's commits, without locking the row.
        if guard is not None and not await guard.scalar(
            select(func.pg_try_advisory_xact_lock(task_id))
        ):
            await db.rollback()
            return None
        await db.execute(
            update(Task)
            .where(Task.id == task_id)
            .values(status=TaskStatus.RUNNING, started_at=now())
        )
    await db.commit()
    return task_id


async def clean_up_logs(db: AsyncSession, log_store: LogStore, batch: int = 500) -> int:
    """Delete logs of deleted LLM calls (the log_deletions outbox, filled
    by a DB trigger). A row is removed only after its log is gone."""
    call_ids = list(
        await db.scalars(select(LogDeletion.call_id).limit(batch).with_for_update(skip_locked=True))
    )
    for call_id in call_ids:
        await log_store.delete(call_id)
    if call_ids:
        await db.execute(delete(LogDeletion).where(LogDeletion.call_id.in_(call_ids)))
        await db.commit()
    return len(call_ids)


class Executor:
    def __init__(
        self,
        session_factory: SessionFactory,
        settings: Settings,
        log_store: LogStore,
        adapters: dict[str, Adapter],
        http: httpx.AsyncClient | None = None,
        resolver: Resolver = resolve,
    ) -> None:
        self.session_factory = session_factory
        self.settings = settings
        self.registry = Registry(settings)
        self.log_store = log_store
        self.llm = LlmManager(session_factory, log_store, adapters, settings=settings)
        # One HTTP client for search and page downloads.
        self.http = http or httpx.AsyncClient(
            timeout=httpx.Timeout(15.0), headers={"User-Agent": settings.fetch_user_agent}
        )
        self.runner = TaskRunner(session_factory, self.llm, settings, self.http, resolver)

    async def start(self) -> None:
        async with self.session_factory() as db:
            requeued = await recover_tasks(db)
        async with self.session_factory() as db:
            # Negative keys are reserved for maintenance, positive keys for tasks.
            await db.execute(select(func.pg_advisory_xact_lock(-1)))
            added = await sync_pipelines(db, Path(self.settings.pipelines_dir))
        log.info(
            "control started: %s tasks queued again, new versions: %s",
            requeued,
            ", ".join(added) or "none",
        )

    async def run_once(self) -> bool:
        """Direct single step for offline tests and the database demo only."""
        async with self.session_factory() as guard, guard.begin():
            # Establish the outer transaction before using short-lived sessions.
            await guard.execute(select(1))
            async with self.session_factory() as db:
                task_id = await claim_next_task(db, guard)
            if task_id is None:
                return False
            log.info("task %s: started", task_id)
            status = await self.runner.run(task_id)
            log.info("task %s: %s", task_id, status)
            return True

    async def handle(self, broker: Broker, msg: Msg, pool: str = "default") -> None:
        parts = msg.subject.split(".")
        if (
            len(parts) != 4
            or parts[:2] != [broker.jobs, pool]
            or not parts[2].isascii()
            or not parts[2].isdigit()
            or len(parts[2]) > 19
            or not 0 < int(parts[2]) < 2**63
        ):
            await msg.term()
            return
        task_id, previous = int(parts[2]), parts[3]
        lease = None
        try:
            async with broker.heartbeat(msg):
                async with self.session_factory() as guard, guard.begin():
                    if not await guard.scalar(select(func.pg_try_advisory_xact_lock(task_id))):
                        self.registry.defer(msg.subject, "locked", 2)
                        await msg.nak(delay=2)
                        return
                    async with self.session_factory() as db:
                        row = (
                            await db.execute(
                                select(Task, Model, ModelProvider.adapter, ModelProvider.secret_id)
                                .join(Model, Model.id == Task.model_id)
                                .join(ModelProvider, ModelProvider.id == Model.provider_id)
                                .where(Task.id == task_id, Task.status == TaskStatus.QUEUED)
                                .with_for_update(of=Task)
                            )
                        ).first()
                        if (
                            row is None
                            or generation(row.Task.started_at) != previous
                            or self.settings.provider_pools.get(row.Model.provider_id, "default")
                            != pool
                        ):
                            await db.rollback()
                            await msg.ack_sync()
                            return
                        lease = self.registry.reserve(
                            pool, task_id, row.Model, row.adapter, keyed=row.secret_id is not None
                        )
                        if not lease:
                            await db.rollback()
                            self.registry.defer(msg.subject, "retry", 5)
                            await msg.nak(delay=5)
                            return
                        row.Task.status = TaskStatus.RUNNING
                        row.Task.started_at = lease.started_at = now()
                        model_id = row.Model.id
                        await db.commit()
                        self.registry.record(lease, model_id)
                        self.registry.deferrals.pop(msg.subject, None)
                    await self.execute(broker, lease, previous)
        except Disconnected:
            log.warning("worker lost during task %s", task_id)
            async with self.session_factory() as db:
                await recover_tasks(db)
            await Dispatcher().publish_queued(self.session_factory, broker, self.settings, task_id)
        finally:
            if lease:
                if lease.peer.in_step:
                    # An aborted conversation cannot be reused for a different task.
                    lease.peer.closed.set()
                    await lease.peer.socket.close()
                self.registry.release(lease)
        await msg.ack_sync()

    async def execute(self, broker: Broker, lease: Lease, previous: str):
        task_id = lease.task_id
        meta = dict(pool=lease.peer.pool, worker=lease.peer.id, run=previous)
        log.info("worker %s: task %s started", lease.peer.id, task_id)
        await broker.event(task_id, TaskStatus.RUNNING, **meta)
        await self.runner.run(task_id, lease)
        async with self.session_factory() as db:
            status = await db.scalar(select(Task.status).where(Task.id == task_id))
        if status in {TaskStatus.IN_REVIEW, TaskStatus.FAILED, TaskStatus.CANCELLED}:
            await broker.event(task_id, status, **meta)

    async def consume(self, broker: Broker, pool: str, jobs: asyncio.TaskGroup):
        sub = await broker.js.pull_subscribe_bind(stream=broker.jobs, consumer=pool)
        # Bound concurrent claim transactions even if a large backlog cannot fit.
        slots = asyncio.Semaphore(self.settings.pool_limits[pool])

        async def deliver(msg):
            try:
                await self.handle(broker, msg, pool)
            except Exception:
                log.exception("delivery interrupted")
            finally:
                slots.release()

        while True:
            self.registry.changed.clear()
            if not self.registry.available(pool):
                await self.registry.changed.wait()
                continue
            await slots.acquire()
            try:
                (msg,) = await sub.fetch(1, timeout=5)
            except nats.errors.TimeoutError:
                slots.release()
                continue
            jobs.create_task(deliver(msg))

    async def deliveries(self):
        # A broker reconnect must not cancel an active external call.
        async with asyncio.TaskGroup() as jobs:
            while True:
                try:
                    async with connect(self.settings) as broker:
                        monitor = Monitor(self.registry, self.session_factory, broker)
                        await broker.client.subscribe(broker.operations, cb=monitor.handle)
                        await broker.client.subscribe("autolab_v1.workers", cb=self.registry.report)
                        await broker.client.subscribe(
                            f"{broker.events}.cancelled", cb=self.registry.on_cancel
                        )
                        async with asyncio.TaskGroup() as group:
                            for pool in self.settings.pool_limits:
                                group.create_task(self.consume(broker, pool, jobs))
                            while broker.client.is_connected:
                                await asyncio.sleep(1)
                            raise ConnectionError
                except Exception:
                    log.exception("delivery interrupted, retrying in 3 seconds")
                    await asyncio.sleep(3)

    async def _cleanup_forever(self) -> None:
        while True:
            try:
                async with self.session_factory() as db:
                    removed = await clean_up_logs(db, self.log_store)
                if removed:
                    log.info("removed %s deleted LLM logs", removed)
            except Exception:
                log.exception("log cleanup failed")
            await asyncio.sleep(self.settings.log_cleanup_seconds)
