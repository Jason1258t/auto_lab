"""Read-only scheduler diagnostics and explicit worker admission changes."""

import asyncio
import logging
from collections import Counter
from datetime import UTC, datetime
from math import ceil
from time import monotonic

from nats.js.errors import NotFoundError
from pydantic import TypeAdapter
from sqlalchemy import func, select
from sqlalchemy.orm import load_only

from autolab.broker import Broker, generation
from autolab.control.placement import compare
from autolab.control.scheduler import Registry
from autolab.db.models import AccountGateway, Model, ModelProvider, Task
from autolab.db.models.enums import TaskStatus
from autolab.operations import (
    GatewayReading,
    Inspect,
    ListModules,
    ModuleCatalog,
    ModuleOption,
    Operations,
    PoolReading,
    SetWorker,
    TaskReading,
    TaskWait,
    WaitState,
    WorkerState,
)

log = logging.getLogger(__name__)
request = TypeAdapter(TaskWait | Inspect | SetWorker | ListModules)
active_statuses = (TaskStatus.QUEUED, TaskStatus.RUNNING)


class Monitor:
    def __init__(self, registry: Registry, sessions, broker: Broker):
        self.registry = registry
        self.sessions = sessions
        self.broker = broker

    async def handle(self, msg):
        if not msg.reply or not msg.reply.startswith("_INBOX."):
            return
        try:
            command = request.validate_json(msg.data)
            if isinstance(command, ListModules):
                result = ModuleCatalog(
                    modules=[
                        ModuleOption(alias=alias, tool=module.tool, kind=module.kind)
                        for alias, module in sorted(self.registry.settings.mcp_modules.items())
                        if module.allows(command.workspace_id)
                    ]
                )
            elif isinstance(command, TaskWait):
                async with asyncio.timeout(1):
                    result = await self.wait_state(command.wait_for)
            elif isinstance(command, SetWorker):
                if not self.registry.set_paused(command.pool, command.worker_id, command.paused):
                    await msg.respond(b"unknown_worker")
                    return
                log.info(
                    "admin %s set worker %s/%s paused=%s",
                    command.admin_id,
                    command.pool,
                    command.worker_id,
                    command.paused,
                )
                result = WorkerState(paused=command.paused)
            else:
                async with asyncio.timeout(2):
                    result = await self.snapshot(command)
            payload = result.model_dump_json().encode()
        except Exception:
            log.exception("control request failed")
            payload = b"unavailable"
        await msg.respond(payload)

    async def wait_state(self, task_id):
        async with self.sessions() as db:
            row = (
                await db.execute(
                    select(
                        Task.id,
                        Task.status,
                        Task.started_at,
                        Model,
                        ModelProvider.adapter,
                        ModelProvider.secret_id.is_not(None).label("keyed"),
                    )
                    .join(Model, Model.id == Task.model_id)
                    .join(ModelProvider, Model.provider_id == ModelProvider.id)
                    .where(Task.id == task_id, Task.status.in_(active_statuses))
                )
            ).first()
        if not row:
            return WaitState()
        reading = self.task(row, await self.delivery(row))
        if reading.waiting_for_quota:
            return WaitState(reason="quota")
        if reading.placement and reading.placement.blocker:
            candidates = reading.placement.candidates
            if (
                reading.placement.blocker == "no_match"
                and candidates
                and all(candidate.reason == "paused" for candidate in candidates)
            ):
                return WaitState(reason="paused")
            return WaitState(reason=reading.placement.blocker)
        return WaitState(
            reason=reading.delivery if reading.delivery in ("missing", "locked", "retry") else None
        )

    def pool(self, provider):
        return self.registry.settings.provider_pools.get(provider, "default")

    async def consumer(self, pool):
        try:
            return await self.broker.js.consumer_info(self.broker.jobs, pool)
        except NotFoundError:
            return None

    async def delivery(self, row):
        if row.status != TaskStatus.QUEUED:
            return None
        pool = self.pool(row.Model.provider_id)
        subject = f"{self.broker.jobs}.{pool}.{row.id}.{generation(row.started_at)}"
        try:
            await self.broker.js.get_last_msg(self.broker.jobs, subject)
        except NotFoundError:
            return "missing"
        reason, until = self.registry.deferrals.get(subject, ("pending", 0))
        return reason if until > monotonic() else "pending"

    def task(self, row, delivery):
        model = row.Model
        pool = self.pool(model.provider_id)
        task = TaskReading(
            task_id=row.id,
            provider_id=model.provider_id,
            model_id=model.id,
            pool=pool,
            state="untracked",
        )
        if row.status == TaskStatus.QUEUED:
            task.state = "queued"
            task.delivery = delivery
            task.placement = compare(self.registry, pool, model, row.adapter, keyed=row.keyed)
        else:
            for lease in self.registry.active.values():
                if lease.task_id == row.id and lease.started_at == row.started_at:
                    task.state = "running"
                    task.worker_id = lease.peer.id
                    task.assigned_at = lease.started_at
                    task.placement = lease.placement
                    task.waiting_for_quota = lease.waiting_for_quota
                    break
        return task

    def gateways(self, names, queued):
        registry = self.registry
        for key in sorted(
            names.keys()
            | queued.keys()
            | registry.windows.keys()
            | registry.settings.gateway_limits.keys()
        ):
            window = registry.windows.get(key)
            limit = registry.settings.gateway_limits.get(key)
            retry = ceil(window.delay()) if window else 0
            yield GatewayReading(
                provider_id=key,
                name=names.get(key),
                queued=queued[key],
                occupied=registry.occupied(key),
                concurrent=limit.concurrent if limit else None,
                requests=len(window.starts) if window else 0,
                rpm=limit.rpm if limit else None,
                retry_seconds=retry,
                rate_limited=bool(window and window.rate_limited),
            )

    async def snapshot(self, query: Inspect):
        registry = self.registry
        limits = registry.settings.pool_limits
        queued = Counter()
        counts = Counter()
        rows = []
        async with self.sessions() as db:
            names = dict(
                (
                    await db.execute(
                        select(ModelProvider.id, ModelProvider.name).where(
                            ~ModelProvider.id.in_(select(AccountGateway.provider_id))
                        )
                    )
                ).all()
            )
            totals = await db.execute(
                select(Model.provider_id, Task.status, func.count())
                .join(Model, Model.id == Task.model_id)
                .where(Task.status.in_(active_statuses))
                .group_by(Model.provider_id, Task.status)
            )
            for provider, status, count in totals:
                counts[self.pool(provider), status] += count
                if status == TaskStatus.QUEUED:
                    queued[provider] += count
            if not query.recent:
                page = (
                    select(
                        Task.id,
                        Task.status,
                        Task.started_at,
                        Model,
                        ModelProvider.adapter,
                        ModelProvider.secret_id.is_not(None).label("keyed"),
                    )
                    .join(Model, Model.id == Task.model_id)
                    .join(ModelProvider, ModelProvider.id == Model.provider_id)
                    .where(Task.status.in_(active_statuses))
                    .options(
                        load_only(
                            Model.id, Model.provider_id, Model.name, Model.ram_mb, Model.vram_mb
                        )
                    )
                    .order_by(Task.created_at, Task.id)
                )
                if query.task_id is not None:
                    page = page.where(Task.id == query.task_id)
                    rows = (await db.execute(page)).all()
                    total = len(rows)
                    rows = rows[query.offset :]
                else:
                    rows = (await db.execute(page.offset(query.offset).limit(query.limit))).all()
                    total = sum(counts.values())

        info = await asyncio.gather(*(self.consumer(pool) for pool in limits))
        pools = []
        deliveries = await asyncio.gather(*(self.delivery(row) for row in rows))
        for (pool, capacity), consumer in zip(limits.items(), info, strict=True):
            pools.append(
                PoolReading(
                    pool=pool,
                    capacity=capacity,
                    queued=counts[pool, TaskStatus.QUEUED],
                    running=counts[pool, TaskStatus.RUNNING],
                    occupied=sum(a.peer.pool == pool for a in registry.active.values()),
                    pending=consumer.num_pending if consumer else None,
                    unacknowledged=consumer.num_ack_pending if consumer else None,
                    redelivered=consumer.num_redelivered if consumer else None,
                )
            )
        if query.recent:
            recent = [
                item
                for item in registry.history
                if query.task_id is None or query.task_id == item.task_id
            ]
            total = len(recent)
            tasks = recent[query.offset : query.offset + query.limit]
        else:
            tasks = [self.task(row, d) for row, d in zip(rows, deliveries, strict=True)]
        return Operations(
            sampled_at=datetime.now(UTC),
            workers=list(registry.readings()),
            pools=pools,
            gateways=list(self.gateways(names, queued)),
            tasks=tasks,
            total=total,
        )
