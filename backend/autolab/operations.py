"""Private control requests and the admin read model. No workspace or credential data."""

from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

from autolab.config import PoolName
from autolab.wire import Identifier, Stats


class Inspect(BaseModel):
    model_config = ConfigDict(extra="forbid")
    offset: Annotated[int, Field(ge=0, le=2**31 - 1)] = 0
    limit: Annotated[int, Field(ge=1, le=25)] = 10
    task_id: Annotated[int, Field(gt=0, lt=2**63)] | None = None
    recent: bool = False


class WorkerState(BaseModel):
    model_config = ConfigDict(extra="forbid")
    paused: bool


class SetWorker(WorkerState):
    worker_id: Identifier
    pool: PoolName
    admin_id: int


class WorkerReading(BaseModel):
    worker_id: str
    pool: str
    live: bool
    paused: bool
    age_seconds: float | None
    stats: Stats | None
    provider_ids: list[int]
    task_id: int | None


class PoolReading(BaseModel):
    pool: str
    queued: int
    running: int
    occupied: int
    capacity: int
    pending: int | None
    unacknowledged: int | None
    redelivered: int | None


class GatewayReading(BaseModel):
    provider_id: int
    name: str | None
    queued: int
    occupied: int
    concurrent: int | None
    requests: int
    rpm: int | None
    retry_seconds: int
    rate_limited: bool


class Candidate(Stats):
    worker_id: str
    reason: Literal[
        "eligible",
        "offline",
        "paused",
        "busy",
        "provider",
        "api",
        "model",
        "ram",
        "unknown_vram",
        "vram",
    ]


class Placement(BaseModel):
    worker_side: bool
    min_ram_mb: int
    min_vram_mb: int
    candidates: list[Candidate]
    blocker: (
        Literal[
            "concurrency",
            "rpm",
            "rate_limited",
            "pool_full",
            "no_workers",
            "no_match",
        ]
        | None
    )
    criterion: Literal["only", "cpu", "vram", "ram", "oldest", "identifier"] | None


class TaskReading(BaseModel):
    task_id: int
    provider_id: int
    model_id: int
    pool: str
    state: Literal["queued", "running", "recent", "untracked"]
    worker_id: str | None = None
    assigned_at: datetime | None = None
    placement: Placement | None = None
    delivery: Literal["missing", "pending", "locked", "retry", "unknown"] | None = None
    waiting_for_quota: bool = False


class Operations(BaseModel):
    sampled_at: datetime
    workers: list[WorkerReading]
    pools: list[PoolReading]
    gateways: list[GatewayReading]
    tasks: list[TaskReading]
    total: int
