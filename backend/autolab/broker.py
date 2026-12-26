"""Private JetStream subjects. Only identifiers and status metadata cross the bus."""

import asyncio
import json
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime

import nats
from nats.aio.msg import Msg
from nats.js import api
from nats.js.client import JetStreamContext
from nats.js.errors import APIError

from autolab.config import Settings
from autolab.db.models.enums import TaskStatus

log = logging.getLogger(__name__)
ACK_WAIT = 30


def generation(started_at: datetime | None) -> str:
    """The previous start identifies a queue entry, including review and recovery."""
    return started_at.astimezone(UTC).strftime("%Y%m%d%H%M%S%f") if started_at else "new"


class Broker:
    def __init__(self, js: JetStreamContext, prefix: str = "autolab_v1", *, client=None):
        self.client = client
        self.js = js
        self.operations = f"{prefix}.operations"
        self.jobs = f"{prefix}_jobs"
        self.events = f"{prefix}_events"

    async def provision(self, limits: dict[str, int]) -> None:
        await self.js.add_stream(
            name=self.jobs,
            subjects=[f"{self.jobs}.*.*.*"],
            retention=api.RetentionPolicy.WORK_QUEUE,
            storage=api.StorageType.FILE,
            max_bytes=64 * 1024 * 1024,
            discard=api.DiscardPolicy.NEW,
        )
        await self.js.add_stream(
            name=self.events,
            subjects=[f"{self.events}.*"],
            storage=api.StorageType.FILE,
            max_age=86400,
            max_bytes=16 * 1024 * 1024,
        )
        for pool in limits:
            await self.js.add_consumer(
                self.jobs,
                durable_name=pool,
                filter_subject=f"{self.jobs}.{pool}.*.*",
                ack_policy=api.AckPolicy.EXPLICIT,
                ack_wait=ACK_WAIT,
                # A delayed NAK still counts as pending. Do not let a blocked
                # provider hide later work. The coordinator enforces pool limits.
                max_ack_pending=-1,
            )

    async def enqueue(self, pool: str, task_id: int, started_at: datetime | None) -> bool:
        subject = f"{self.jobs}.{pool}.{task_id}.{generation(started_at)}"
        try:
            # One outstanding message per queue entry, even with multiple API replicas.
            await self.js.publish(subject, headers={api.Header.EXPECTED_LAST_SUBJECT_SEQUENCE: "0"})
        except APIError as exc:
            if exc.err_code == 10071:  # Wrong last sequence: already outstanding.
                return False
            raise
        return True

    @asynccontextmanager
    async def heartbeat(self, msg: Msg) -> AsyncIterator[None]:
        pulse = asyncio.create_task(self._heartbeat(msg))
        try:
            yield
        finally:
            pulse.cancel()
            await asyncio.gather(pulse, return_exceptions=True)

    async def _heartbeat(self, msg: Msg) -> None:
        while True:
            await asyncio.sleep(ACK_WAIT / 3)
            try:
                await msg.in_progress()
            except (nats.errors.Error, OSError):
                log.warning("lost broker heartbeat for %s", msg.subject)
                return  # Keep the DB guard until the runner returns.

    async def event(
        self,
        task_id: int,
        status: TaskStatus,
        *,
        pool: str | None = None,
        worker: str | None = None,
        run: str | None = None,
    ) -> None:
        data = dict(
            task_id=task_id,
            status=status,
            at=datetime.now(UTC).isoformat(),
            pool=pool,
            worker=worker,
            run=run,
        )
        try:
            await self.js.publish(f"{self.events}.{status}", json.dumps(data).encode(), timeout=1)
        except (nats.errors.Error, TimeoutError, OSError):
            # A monitoring outage must never turn a completed task into a retry.
            log.warning("event unavailable: task %s %s", task_id, status, exc_info=True)


@asynccontextmanager
async def connect(settings: Settings) -> AsyncIterator[Broker]:
    # Recreate subscriptions and check topology on every connection.
    nc = await nats.connect(
        settings.nats_url.get_secret_value(),
        allow_reconnect=False,
        max_reconnect_attempts=1,
        connect_timeout=2,
    )
    try:
        yield Broker(nc.jetstream(), client=nc)
    finally:
        await nc.close()
