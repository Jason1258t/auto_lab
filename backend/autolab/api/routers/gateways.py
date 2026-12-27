"""Owner-only gateway management. Keys are write-only fields."""

from typing import Annotated

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, ConfigDict, Field, SecretStr, StringConstraints, field_validator
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert

from autolab.api.deps import CurrentPrincipal, DbSession, SettingsDep
from autolab.db.models import AccountGateway, Model, ModelProvider, WorkspaceGateway
from autolab.errors import AppError
from autolab.gateway_store import GatewayStore
from autolab.services import catalog, gateways
from autolab.services.permissions import (
    load_access,
    lock_workspace,
    require_not_archived,
    require_task_editor,
)

router = APIRouter(prefix="/gateways", tags=["gateways"])
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]


def require_secure_origin(request: Request) -> None:
    if request.url.scheme != "https" and request.url.hostname not in {
        "localhost",
        "127.0.0.1",
        "::1",
    }:
        raise AppError(400, "secure_origin", "Use HTTPS or localhost to submit a key")


class KeyIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    api_key: SecretStr

    @field_validator("api_key")
    @classmethod
    def validate_key(cls, key: SecretStr) -> SecretStr:
        value = key.get_secret_value()
        if not 1 <= len(value) <= 4096 or not all(33 <= ord(c) <= 126 for c in value):
            raise ValueError("An API key must be printable ASCII without spaces")
        return key


class GatewayIn(KeyIn):
    name: Name
    endpoint: Name


class GatewayModelIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: Name
    context_length: int = Field(gt=0, lt=2**31)


class CatalogEntry(BaseModel):
    name: str
    context_length: int | None


class GatewayOut(BaseModel):
    id: int
    name: str
    adapter: str
    base_url: str
    has_key: bool
    models: list[str]
    workspace_ids: list[int]


class EndpointOut(BaseModel):
    name: str
    adapter: str
    base_url: str
    discover: bool


class KeyStorageOut(BaseModel):
    configured: bool
    secure_origin: bool


@router.get("/storage")
async def storage(request: Request, _: CurrentPrincipal, settings: SettingsDep) -> KeyStorageOut:
    try:
        require_secure_origin(request)
        secure = True
    except AppError:
        secure = False
    return KeyStorageOut(configured=GatewayStore(settings).configured(), secure_origin=secure)


@router.get("/endpoints")
async def endpoints(_: CurrentPrincipal, settings: SettingsDep) -> list[EndpointOut]:
    return [
        EndpointOut(
            name=name,
            adapter=adapter,
            base_url=url,
            discover=url in (gateways.NVIDIA, gateways.SYBIL),
        )
        for name, (adapter, url) in gateways.endpoints(settings).items()
    ]


@router.get("/catalog")
async def discover(endpoint: str, _: CurrentPrincipal, settings: SettingsDep) -> list[CatalogEntry]:
    target = gateways.endpoints(settings).get(endpoint)
    if not target:
        raise AppError(422, "unknown_endpoint", "Select an approved endpoint")
    return [
        CatalogEntry(name=name, context_length=context)
        for name, context in await gateways.public_models(target[1])
    ]


@router.get("")
async def mine(principal: CurrentPrincipal, db: DbSession) -> list[GatewayOut]:
    rows = await db.execute(
        select(AccountGateway, ModelProvider)
        .join(ModelProvider)
        .where(AccountGateway.owner_id == principal.user.id)
        .order_by(AccountGateway.name)
    )
    result = {
        provider.id: GatewayOut(
            id=provider.id,
            name=account.name,
            adapter=provider.adapter,
            base_url=provider.base_url,
            has_key=bool(provider.secret_id),
            models=[],
            workspace_ids=[],
        )
        for account, provider in rows
    }
    for pid, name in await db.execute(
        select(Model.provider_id, Model.name)
        .where(Model.provider_id.in_(result.keys()))
        .order_by(Model.name)
    ):
        result[pid].models.append(name)
    for grant in await db.scalars(
        select(WorkspaceGateway).where(WorkspaceGateway.provider_id.in_(result.keys()))
    ):
        result[grant.provider_id].workspace_ids.append(grant.workspace_id)
    return list(result.values())


@router.post("", status_code=201, dependencies=[Depends(require_secure_origin)])
async def create(
    body: GatewayIn, principal: CurrentPrincipal, db: DbSession, settings: SettingsDep
) -> int:
    return await gateways.create(
        db, settings, principal.user.id, body.name, body.endpoint, body.api_key
    )


@router.put("/{provider_id}/key", status_code=204, dependencies=[Depends(require_secure_origin)])
async def replace_key(
    provider_id: int, body: KeyIn, principal: CurrentPrincipal, db: DbSession, settings: SettingsDep
) -> None:
    provider = await gateways.owned(db, principal.user.id, provider_id)
    await gateways.save_key(db, GatewayStore(settings), provider, principal.user.id, body.api_key)


@router.delete("/{provider_id}/key", status_code=204)
async def erase_key(
    provider_id: int, principal: CurrentPrincipal, db: DbSession, settings: SettingsDep
) -> None:
    provider = await gateways.owned(db, principal.user.id, provider_id)
    await gateways.revoke(db, GatewayStore(settings), provider)


@router.post("/{provider_id}/models", status_code=201)
async def add_model(
    provider_id: int, body: GatewayModelIn, principal: CurrentPrincipal, db: DbSession
) -> int:
    await gateways.owned(db, principal.user.id, provider_id)
    model = Model(provider_id=provider_id, **body.model_dump())
    db.add(model)
    await catalog.save_model(db, model)
    return model.id


@router.put("/{provider_id}/workspaces/{workspace_id}", status_code=204)
async def attach(
    provider_id: int, workspace_id: int, principal: CurrentPrincipal, db: DbSession
) -> None:
    provider = await gateways.owned(db, principal.user.id, provider_id)
    access = await load_access(db, workspace_id, principal.user)
    access = await lock_workspace(db, access)
    require_task_editor(access)
    require_not_archived(access)
    if not provider.secret_id:
        raise AppError(409, "missing_key", "Set an API key first")
    await db.execute(
        insert(WorkspaceGateway)
        .values(provider_id=provider_id, workspace_id=workspace_id)
        .on_conflict_do_nothing()
    )
    await db.commit()


@router.delete("/{provider_id}/workspaces/{workspace_id}", status_code=204)
async def detach(
    provider_id: int, workspace_id: int, principal: CurrentPrincipal, db: DbSession
) -> None:
    # Owners can withdraw a grant even after leaving the workspace.
    await gateways.owned(db, principal.user.id, provider_id)
    await db.execute(
        delete(WorkspaceGateway).where(
            WorkspaceGateway.provider_id == provider_id,
            WorkspaceGateway.workspace_id == workspace_id,
        )
    )
    await db.commit()
