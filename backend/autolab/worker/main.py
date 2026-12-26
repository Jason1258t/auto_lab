"""Pull one JetStream delivery per free worker. PostgreSQL owns task state."""

import asyncio
import logging
import os
import signal
import socket
from pathlib import Path

import httpx
import nats
from nats.aio.msg import Msg
from sqlalchemy import delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from autolab.broker import Broker, connect, generation
from autolab.config import Settings, get_settings
from autolab.db.engine import make_engine, make_session_factory
from autolab.db.models import LogDeletion, Model, Task
from autolab.db.models.enums import TaskStatus
from autolab.logstore import LogStore, make_log_store
from autolab.recovery import recover_tasks
from autolab.worker.llm_manager import LlmManager, SessionFactory
from autolab.worker.runner import TaskRunner, now
from autolab.worker.sync import sync_pipelines
from autolab_engine.gateway import Adapter, make_adapters
from autolab_engine.pipelines import PipelineError
from autolab_engine.web import Resolver, resolve

log = logging.getLogger("autolab.worker")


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


class Worker:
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
        self.worker_id = f"{socket.gethostname()}-{os.getpid()}"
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
            "worker started: %s tasks queued again, new versions: %s",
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

    async def _claim_delivery(self, task_id: int, previous: str) -> bool:
        """The caller holds the execution lock. Never substitute another task."""
        async with self.session_factory() as db:
            row = (
                await db.execute(
                    select(Task, Model.provider_id)
                    .join(Model, Model.id == Task.model_id)
                    .where(Task.id == task_id, Task.status == TaskStatus.QUEUED)
                    .with_for_update(of=Task)
                )
            ).first()
            if row is None:
                return False
            task, provider = row
            if generation(task.started_at) != previous:
                return False
            if self.settings.provider_pools.get(provider, "default") != self.settings.worker_pool:
                log.warning("task %s: stale pool routing", task_id)
                return False
            task.status = TaskStatus.RUNNING
            task.started_at = now()
            await db.commit()
            return True

    async def handle(self, broker: Broker, msg: Msg) -> None:
        pool = self.settings.worker_pool
        parts = msg.subject.split(".")
        if (
            len(parts) != 4
            or parts[:2] != [broker.jobs, pool]
            or not parts[2].isascii()
            or not parts[2].isdigit()
            or len(parts[2]) > 19
            or not 0 < int(parts[2]) < 2**63
        ):
            log.warning("invalid delivery subject")
            await msg.term()
            return
        task_id, previous = int(parts[2]), parts[3]
        async with broker.heartbeat(msg):
            async with self.session_factory() as guard, guard.begin():
                if not await guard.scalar(select(func.pg_try_advisory_xact_lock(task_id))):
                    await msg.nak(delay=2)
                    return
                if await self._claim_delivery(task_id, previous):
                    log.info("worker %s pool %s: task %s started", self.worker_id, pool, task_id)
                    await broker.event(
                        task_id, TaskStatus.RUNNING, pool=pool, worker=self.worker_id, run=previous
                    )
                    await self.runner.run(task_id)
                    # Cancellation may have won the last conditional update.
                    async with self.session_factory() as db:
                        status = await db.scalar(select(Task.status).where(Task.id == task_id))
                    if status in {TaskStatus.IN_REVIEW, TaskStatus.FAILED, TaskStatus.CANCELLED}:
                        await broker.event(
                            task_id, status, pool=pool, worker=self.worker_id, run=previous
                        )
                    log.info("task %s: %s", task_id, status)
        # Deleted, cancelled and old generations are safe to acknowledge too.
        await msg.ack_sync()

    async def consume(self, broker: Broker) -> None:
        pool = self.settings.worker_pool
        info = await broker.js.consumer_info(broker.jobs, pool)
        if info.config.max_ack_pending != self.settings.pool_limits[pool]:
            raise RuntimeError(f"Pool {pool} capacity differs from the API")
        sub = await broker.js.pull_subscribe_bind(stream=broker.jobs, consumer=pool)
        while True:
            try:
                (msg,) = await sub.fetch(1, timeout=5)
            except nats.errors.TimeoutError:
                continue
            await self.handle(broker, msg)

    async def run_forever(self) -> None:
        cleanup = asyncio.create_task(self._cleanup_forever())
        try:
            while True:
                try:
                    async with connect(self.settings) as broker:
                        await self.consume(broker)
                except Exception:
                    log.exception("delivery interrupted, retrying in 3 seconds")
                    await asyncio.sleep(3)
        finally:
            cleanup.cancel()
            await asyncio.gather(cleanup, return_exceptions=True)
            await self.llm.close()
            await self.http.aclose()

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


async def _main() -> None:
    settings = get_settings()
    engine = make_engine(settings.database_url)
    worker = Worker(
        make_session_factory(engine),
        settings,
        make_log_store(settings),
        make_adapters(
            settings.llm_timeout_seconds,
            {
                name: (url, key.get_secret_value())
                for name, (url, key) in settings.provider_credentials.items()
            },
        ),
    )
    # SIGTERM (systemd, docker stop) and Ctrl+C: stop cleanly. A task that
    # is running is queued again at the next start (recover_tasks).
    stop = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGTERM, signal.SIGINT):
        loop.add_signal_handler(sig, stop.set)
    try:
        await worker.start()
        run = asyncio.create_task(worker.run_forever())
        await stop.wait()
        run.cancel()
        await asyncio.gather(run, return_exceptions=True)
        log.info("worker stopped")
    finally:
        await engine.dispose()


def main() -> None:
    logging.basicConfig(
        level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s"
    )
    try:
        asyncio.run(_main())
    except PipelineError as exc:
        log.error("%s", exc)
        raise SystemExit(1) from None


if __name__ == "__main__":
    main()
