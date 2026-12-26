"""Admin-only access to the private control service."""

import asyncio
from typing import Annotated

import nats
from fastapi import APIRouter, Query, Response
from pydantic import ValidationError

from autolab.api.deps import AdminPrincipal, SettingsDep
from autolab.broker import connect
from autolab.config import PoolName
from autolab.errors import AppError
from autolab.operations import Inspect, Operations, SetWorker, WorkerState
from autolab.wire import Identifier

router = APIRouter(prefix="/admin", tags=["admin"])


async def request_control(settings, command, response_type):
    try:
        async with asyncio.timeout(4), connect(settings) as broker:
            reply = await broker.client.request(
                broker.operations, command.model_dump_json().encode(), timeout=2.5
            )
            if reply.data == b"unknown_worker":
                raise AppError(404, "unknown_worker", "Worker not found in this pool")
            return response_type.model_validate_json(reply.data)
    except (TimeoutError, nats.errors.Error, OSError, ValidationError):
        raise AppError(503, "control_unavailable", "Worker control is unavailable") from None


@router.get("/operations")
async def operations(
    _: AdminPrincipal, settings: SettingsDep, response: Response, query: Annotated[Inspect, Query()]
) -> Operations:
    response.headers["Cache-Control"] = "no-store"
    return await request_control(settings, query, Operations)


@router.put("/workers/{pool}/{worker_id}")
async def set_worker(
    pool: PoolName,
    worker_id: Identifier,
    body: WorkerState,
    admin: AdminPrincipal,
    settings: SettingsDep,
) -> WorkerState:
    command = SetWorker(pool=pool, worker_id=worker_id, paused=body.paused, admin_id=admin.user.id)
    return await request_control(settings, command, WorkerState)
