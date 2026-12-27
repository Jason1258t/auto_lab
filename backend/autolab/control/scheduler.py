"""Single event-loop owner of live registrations, allocations and gateway quotas."""

import asyncio
import hmac
import json
import logging
from collections import OrderedDict, deque
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from pathlib import Path
from tempfile import NamedTemporaryFile
from time import monotonic

from pydantic import TypeAdapter
from sqlalchemy import select
from websockets.exceptions import ConnectionClosed

from autolab.config import PoolName, Settings
from autolab.control.placement import compare
from autolab.control.remote import Disconnected, Peer
from autolab.db.models import LlmCall, Model, Task
from autolab.db.models.enums import TaskStatus
from autolab.operations import Placement, TaskReading, WorkerReading
from autolab.wire import Identifier, Registration
from autolab_engine.gateway import RateLimited

log = logging.getLogger(__name__)


class Window:
    def __init__(self, rpm: int | None = None):
        self.rpm = rpm
        self.starts = deque()
        # A cancelled task releases its worker before an already sent HTTP call returns.
        self.outstanding: set[asyncio.Task] = set()
        self.blocked_until = 0.0

    def delay(self):
        now = monotonic()
        while self.starts and self.starts[0] <= now - 60:
            self.starts.popleft()
        delay = max(0, self.blocked_until - now)
        if self.rpm and len(self.starts) >= self.rpm:
            delay = max(delay, self.starts[-self.rpm] + 60 - now)
        return delay

    @property
    def rate_limited(self):
        return self.blocked_until > monotonic()

    def defer(self, seconds):
        self.blocked_until = max(self.blocked_until, monotonic() + seconds)

    def try_start(self):
        if self.delay():
            return False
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
    placement: Placement | None = None
    waiting_for_quota: bool = False
    slot: asyncio.Semaphore | None = None
    calling: bool = False
    wake: asyncio.Event = field(default_factory=asyncio.Event)

    def retain_request(self, request: asyncio.Task) -> None:
        self.window.outstanding.add(request)
        self.calling = False
        slot, self.slot = self.slot, None

        def returned(finished: asyncio.Task):
            self.window.outstanding.discard(finished)
            if slot:
                slot.release()
            if not finished.cancelled():
                error = finished.exception()
                if isinstance(error, RateLimited):
                    self.window.defer(error.retry_after)

        request.add_done_callback(returned)

    async def wait_for_quota(self):
        delay = self.window.delay()
        if delay:
            # Wake on cancellation, disconnect or quota expiry. Recheck the
            # authoritative status even if a cancellation event was missed.
            waits = [asyncio.create_task(event.wait()) for event in (self.peer.closed, self.wake)]
            self.waiting_for_quota = True
            try:
                await asyncio.wait(
                    waits, timeout=min(60, delay), return_when=asyncio.FIRST_COMPLETED
                )
            finally:
                self.waiting_for_quota = False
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
        self.slots = {
            key: asyncio.Semaphore(limit.concurrent)
            for key, limit in settings.gateway_limits.items()
        }
        self.windows = {
            key: Window(limit.rpm) for key, limit in settings.gateway_limits.items() if limit.rpm
        }
        self.changed = asyncio.Event()
        self.paused: set[tuple[str, str]] = set()
        self.pause_file = Path(settings.data_dir) / "worker-pauses.json"
        self.offline = OrderedDict()
        self.history: deque[TaskReading] = deque(maxlen=50)
        self.deferrals = OrderedDict()

    def set_paused(self, pool, worker_id, paused):
        key = (pool, worker_id)
        peer = self.peers.get(worker_id)
        if (not peer or peer.pool != pool) and key not in self.paused and key not in self.offline:
            return False
        updated = self.paused | {key} if paused else self.paused - {key}
        if updated != self.paused:
            # One control leader. Publish the new state only after atomic replacement.
            self.pause_file.parent.mkdir(parents=True, exist_ok=True)
            with NamedTemporaryFile(dir=self.pause_file.parent, delete=False) as tmp:
                path = Path(tmp.name)
                try:
                    tmp.write(json.dumps(sorted(updated)).encode())
                    tmp.flush()
                    path.replace(self.pause_file)
                finally:
                    path.unlink(missing_ok=True)
            self.paused = updated
            self.changed.set()
        return True

    def defer(self, subject, reason, seconds):
        self.deferrals[subject] = (reason, monotonic() + seconds)
        self.deferrals.move_to_end(subject)
        if len(self.deferrals) > 1024:
            self.deferrals.popitem(last=False)

    def readings(self):
        peers = {(p.pool, p.id): p for p in self.peers.values()}
        for key in sorted(peers.keys() | self.offline.keys() | self.paused):
            pool, worker_id = key
            peer = peers.get(key)
            seen = peer.seen if peer else self.offline.get(key)
            lease = self.active.get(worker_id)
            yield WorkerReading(
                worker_id=worker_id,
                pool=pool,
                live=bool(peer and peer.live()),
                paused=key in self.paused,
                age_seconds=round(monotonic() - seen, 1) if seen is not None else None,
                stats=peer.stats if peer else None,
                provider_ids=sorted(peer.providers) if peer else [],
                task_id=lease.task_id if lease and lease.peer.pool == pool else None,
            )

    async def restore(self, db):
        try:
            self.paused = TypeAdapter(set[tuple[PoolName, Identifier]]).validate_json(
                self.pause_file.read_bytes()
            )
        except FileNotFoundError:
            pass
        now = datetime.now(UTC)
        rows = await db.execute(
            select(Model.provider_id, LlmCall.started_at)
            .join(Model, Model.id == LlmCall.model_id)
            .where(LlmCall.started_at > now - timedelta(minutes=1))
            .order_by(LlmCall.started_at)
        )
        for provider, start in rows:
            window = self.windows.setdefault(provider, Window())
            window.starts.append(monotonic() - (now - start).total_seconds())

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
        peer.turn_timeout = self.settings.worker_turn_timeout_seconds
        peer.generation_timeout = self.settings.llm_timeout_seconds
        self.peers[peer.id] = peer
        self.offline.pop((peer.pool, peer.id), None)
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
            self.offline[peer.pool, peer.id] = peer.seen
            if len(self.offline) > 100:
                self.offline.popitem(last=False)
            log.info("worker %s disconnected", peer.id)
            self.changed.set()

    def occupied(self, provider):
        window = self.windows.get(provider)
        return (len(window.outstanding) if window else 0) + sum(
            a.calling and a.provider == provider for a in self.active.values()
        )

    def full(self, pool):
        return (
            sum(a.peer.pool == pool for a in self.active.values())
            >= self.settings.pool_limits[pool]
        )

    def available(self, pool):
        if self.full(pool):
            return []
        return [
            p
            for p in self.peers.values()
            if p.pool == pool
            and p.id not in self.active
            and p.live()
            and (pool, p.id) not in self.paused
        ]

    def reserve(self, pool, task_id, model, adapter, *, keyed=False):
        # No await between testing capacity and taking the slot.
        placement = compare(self, pool, model, adapter, keyed=keyed)
        if placement.blocker:
            return None
        peer = self.peers[placement.candidates[0].worker_id]
        peer.last_assigned = monotonic()
        window = self.windows.setdefault(model.provider_id, Window())
        lease = Lease(
            peer,
            task_id,
            model.provider_id,
            window,
            slot=self.slots.get(model.provider_id),
            worker_api=adapter if placement.worker_side else None,
            placement=placement,
        )
        self.active[peer.id] = lease
        return lease

    def record(self, lease, model_id):
        self.history.appendleft(
            TaskReading(
                task_id=lease.task_id,
                provider_id=lease.provider,
                model_id=model_id,
                pool=lease.peer.pool,
                worker_id=lease.peer.id,
                state="recent",
                assigned_at=lease.started_at,
                placement=lease.placement,
            )
        )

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
                    paused=(p.pool, p.id) in self.paused,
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
                    active=self.occupied(key),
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
