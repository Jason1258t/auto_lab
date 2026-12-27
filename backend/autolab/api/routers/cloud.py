"""Owner-only registration. Never return tokens or their storage references."""

from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel, ConfigDict, Field, SecretStr, field_validator
from sqlalchemy import select

from autolab.api.deps import CurrentPrincipal, DbSession, SettingsDep
from autolab.api.routers.gateways import require_secure_origin
from autolab.api.schemas.tasks import ResourceOut
from autolab.db.models.tasks import WorkspaceMcpServer, WorkspaceResource
from autolab.gateway_store import GatewayStore
from autolab.services import cloud
from autolab.services.permissions import load_access, require_owner

router = APIRouter(prefix="/workspaces/{workspace_id}/cloud/servers", tags=["workspaces"])


class ServerIn(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=100)
    endpoint: str = Field(min_length=1, max_length=2048)
    kind: Literal["mcp_search", "mcp_context"]
    tool: str = Field(pattern=r"^[a-zA-Z0-9_.-]{1,128}$")
    token: SecretStr | None = None

    @field_validator("token")
    @classmethod
    def validate_token(cls, value: SecretStr | None):
        if value is not None:
            token = value.get_secret_value()
            if not 1 <= len(token) <= 4096 or not all(33 <= ord(c) <= 126 for c in token):
                raise ValueError("Invalid bearer token")
        return value


class ServerOut(BaseModel):
    resource_id: int
    endpoint: str
    tool: str
    has_token: bool
    last_attempt_at: datetime | None = None
    last_response_at: datetime | None = None


@router.get("")
async def servers(
    workspace_id: int, principal: CurrentPrincipal, db: DbSession, response: Response
) -> list[ServerOut]:
    owner = require_owner(await load_access(db, workspace_id, principal.user))
    response.headers["Cache-Control"] = "no-store"
    rows = await db.scalars(
        select(WorkspaceMcpServer)
        .join(WorkspaceResource)
        .where(
            WorkspaceResource.workspace_id == workspace_id,
            WorkspaceMcpServer.owner_id == owner.id,
        )
    )
    return [
        ServerOut(
            resource_id=s.resource_id,
            endpoint=s.endpoint,
            tool=s.tool,
            has_token=bool(s.secret_id),
            last_attempt_at=s.last_attempt_at,
            last_response_at=s.last_response_at,
        )
        for s in rows
    ]


@router.post("", status_code=201, dependencies=[Depends(require_secure_origin)])
async def register(
    workspace_id: int,
    body: ServerIn,
    principal: CurrentPrincipal,
    db: DbSession,
    settings: SettingsDep,
) -> ResourceOut:
    access = await load_access(db, workspace_id, principal.user)
    row = await cloud.register(db, access, GatewayStore(settings), **body.model_dump())
    return ResourceOut.model_validate(row)


@router.delete("/{resource_id}", status_code=204)
async def disconnect(
    workspace_id: int,
    resource_id: int,
    principal: CurrentPrincipal,
    db: DbSession,
    settings: SettingsDep,
) -> None:
    access = await load_access(db, workspace_id, principal.user)
    await cloud.disconnect(db, access, resource_id, GatewayStore(settings))
