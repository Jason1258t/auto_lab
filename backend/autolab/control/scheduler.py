"""Single event-loop owner of live registrations, allocations and gateway quotas."""

import asyncio
import hmac
import json
import logging
from collections import deque
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from pathlib import Path
from time import monotonic

from sqlalchemy import select
from websockets.exceptions import ConnectionClosed

from autolab.config import Settings
from autolab.control.remote import Disconnected, Peer
from autolab.db.models import LlmCall, Model, Task
from autolab.db.models.enums import TaskStatus
from autolab.wire import Registration

log = logging.getLogger(__name__)


class Window:
    def __init__(self, rpm: int | None = None):
        self.rpm = rpm
        self.starts = deque()
        self.blocked_until = 0.0

    def delay(self):
        now = monotonic()
        while self.starts and self.starts[0] <= now - 60:
            self.starts.popleft()
        delay = max(0, self.blocked_until - now)
        if self.rpm and len(self.starts) >= self.rpm:
            delay = max(delay, self.starts[-self.rpm] + 60 - now)
        return delay

    def defer(self, seconds):
        self.blocked_until = max(self.blocked_until, monotonic() + seconds)

    def try_start(self):
        if self.delay():
            return False
        if self.rpm:
            self.starts.append(monotonic())
        return True


@dataclass
class Lease:
    peer: Peer
    task_id: int
    provider: int
    window: Window
    started_at: datetime | None = None
    worker_api: str | None = None
    wake: asyncio.Event = field(default_factory=asyncio.Event)

    async def wait_for_quota(self):
        delay = self.window.delay()
        if delay:
            # Wake on cancellation, disconnect or quota expiry. Recheck the
            # authoritative status even if a cancellation event was missed.
            waits = [asyncio.create_task(event.wait()) for event in (self.peer.closed, self.wake)]
            try:
                await asyncio.wait(
                    waits, timeout=min(60, delay), return_when=asyncio.FIRST_COMPLETED
                )
            finally:
                for pending in waits:
                    pending.cancel()
                await asyncio.gather(*waits, return_exceptions=True)
                self.wake.clear()
        if not self.peer.live():
            raise Disconnected

    async def verify(self, db):
        """Fence writes from an old run if its guard connection was lost."""
        row = (
            await db.execute(
                select(Task.status, Task.started_at)
                .where(Task.id == self.task_id)
                .with_for_update()
            )
        ).first()
        if (
            row is None
            or self.started_at is None
            or row.started_at != self.started_at
            or row.status not in (TaskStatus.RUNNING, TaskStatus.CANCELLED)
        ):
            raise Disconnected
        return row.status


class Registry:
    def __init__(self, settings: Settings):
        self.settings = settings
        self.peers: dict[str, Peer] = {}
        self.active: dict[str, Lease] = {}
        self.windows = {
            key: Window(limit.rpm) for key, limit in settings.gateway_limits.items() if limit.rpm
        }
        self.changed = asyncio.Event()

    async def restore(self, db):
        if self.windows:
            now = datetime.now(UTC)
            rows = await db.execute(
                select(Model.provider_id, LlmCall.started_at)
                .join(Model, Model.id == LlmCall.model_id)
                .where(
                    Model.provider_id.in_(self.windows),
                    LlmCall.started_at > now - timedelta(minutes=1),
                )
                .order_by(LlmCall.started_at)
            )
            for provider, start in rows:
                self.windows[provider].starts.append(monotonic() - (now - start).total_seconds())

    async def register(self, socket):
        try:
            raw = await asyncio.wait_for(socket.recv(), 5)
            if len(raw) > 65536:
                raise ValueError
            hello = Registration.model_validate_json(raw)
            path = Path(self.settings.worker_tokens_dir) / hello.pool / hello.worker_id
            secret = path.read_bytes().strip()
            if (
                hello.pool not in self.settings.pool_limits
                or len(secret) < 32
                or not hmac.compare_digest(secret, hello.token.get_secret_value().encode())
                or hello.worker_id in self.peers
                or hello.worker_id in self.active
            ):
                raise ValueError
        except (ValueError, OSError, ConnectionClosed):
            await socket.close(1008, "registration rejected")
            return
        peer = Peer(hello, socket)
        self.peers[peer.id] = peer
        try:
            await socket.send("registered")
            self.changed.set()
            log.info("worker %s joined %s", peer.id, peer.pool)
            await peer.listen()
        except (ConnectionClosed, ValueError, TimeoutError, TypeError, KeyError):
            pass
        finally:
            peer.closed.set()
            del self.peers[peer.id]
            log.info("worker %s disconnected", peer.id)
            self.changed.set()

    def available(self, pool):
        if (
            sum(a.peer.pool == pool for a in self.active.values())
            >= self.settings.pool_limits[pool]
        ):
            return []
        return [
            p
            for p in self.peers.values()
            if p.pool == pool and p.id not in self.active and p.live()
        ]

    def reserve(self, pool, task_id, model, adapter, *, keyed=False):
        # No await between testing capacity and taking the slot.
        provider = model.provider_id
        limit = self.settings.gateway_limits.get(provider)
        if limit and sum(a.provider == provider for a in self.active.values()) >= limit.concurrent:
            return None
        window = self.windows.setdefault(provider, Window())
        if window.delay():
            return None
        local = provider in self.settings.worker_provider_ids and not keyed
        ram = (model.ram_mb or 0) if local else 0
        vram = (model.vram_mb or 0) if local else 0
        eligible = [
            p
            for p in self.available(pool)
            if p.stats.ram_mb >= max(1, ram)
            and (p.stats.vram_mb or 0) >= vram
            and (not local or p.supports(provider, adapter, model.name))
        ]
        if not eligible:
            return None

        def rank(p):
            return (
                p.stats.cpu_percent,
                -(p.stats.vram_mb or 0) if vram else 0,
                -p.stats.ram_mb,
                p.last_assigned,
                p.id,
            )

        peer = min(eligible, key=rank)
        peer.last_assigned = monotonic()
        lease = Lease(peer, task_id, provider, window, worker_api=adapter if local else None)
        self.active[peer.id] = lease
        return lease

    def release(self, lease):
        if self.active.get(lease.peer.id) is lease:
            del self.active[lease.peer.id]
            self.changed.set()

    def snapshot(self):
        return {
            "workers": [
                dict(
                    id=p.id,
                    pool=p.pool,
                    providers={k: v.model_dump() for k, v in p.providers.items()},
                    **p.stats.model_dump(),
                    age_seconds=round(monotonic() - p.seen, 1),
                    live=p.live(),
                    task_id=a.task_id if (a := self.active.get(p.id)) else None,
                    provider_id=a.provider if a else None,
                )
                for p in self.peers.values()
            ],
            "gateways": {
                key: dict(
                    **(
                        limit.model_dump()
                        if (limit := self.settings.gateway_limits.get(key))
                        else {}
                    ),
                    active=sum(a.provider == key for a in self.active.values()),
                    retry_seconds=round(w.delay(), 2) if (w := self.windows.get(key)) else 0,
                )
                for key in self.windows.keys() | self.settings.gateway_limits.keys()
            },
        }

    async def on_cancel(self, msg):
        try:
            task_id = json.loads(msg.data)["task_id"]
        except (ValueError, KeyError, TypeError):
            return
        for lease in self.active.values():
            if lease.task_id == task_id:
                lease.wake.set()

    async def report(self, msg):
        if msg.reply and msg.reply.startswith("_INBOX."):
            await msg.respond(json.dumps(self.snapshot()).encode())
