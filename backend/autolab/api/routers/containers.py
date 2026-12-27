"""Owner controls. Source never becomes part of a task or the resource catalog."""

from typing import Annotated

from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator
from sqlalchemy import select
from sqlalchemy.orm import defer

from autolab import containers
from autolab.api.deps import CurrentPrincipal, DbSession, SettingsDep
from autolab.api.routers.gateways import require_secure_origin
from autolab.api.schemas.tasks import ResourceOut
from autolab.db.models import Workspace
from autolab.db.models.tasks import WorkspaceContainer, WorkspaceResource
from autolab.errors import AppError
from autolab.services.permissions import load_access, require_not_archived, require_owner
from autolab.services.plugins import ContainerManifest
from autolab.services.resources import insert_resource

router = APIRouter(prefix="/workspaces/{workspace_id}/cloud/containers", tags=["workspaces"])


class ContainerIn(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
    kind: containers.Kind
    image_id: str = Field(pattern=r"^sha256:[0-9a-f]{64}$")
    source: str | None = Field(default=None, min_length=1, max_length=65536)
    tool: str | None = Field(default=None, pattern=r"^[a-zA-Z0-9_.-]{1,128}$")
    manifest: ContainerManifest | None = None

    @model_validator(mode="after")
    def check_contract(self):
        plugin = self.kind == "plugin"
        if plugin != bool(self.manifest) or plugin == bool(self.tool):
            raise ValueError("Wrong contract")
        if "\0" in self.name or (
            self.source is not None and (not self.source.strip() or "\0" in self.source)
        ):
            raise ValueError("Invalid source or name")
        return self


class Deployment(BaseModel):
    name: str
    kind: containers.Kind
    image_id: str
    tool: str | None
    manifest: ContainerManifest | None
    resource_id: int
    enabled: bool
    state: containers.State


class CloudOverview(BaseModel):
    online: bool
    images: list[containers.Image]
    deployments: list[Deployment]


class Switch(BaseModel):
    enabled: bool = Field(strict=True)


class Sample(BaseModel):
    text: str = Field(default="", max_length=8000)


async def active_owner(workspace_id, principal, db, *, lock=False):
    access = await load_access(db, workspace_id, principal.user)
    owner = require_owner(access)
    require_not_archived(access)
    if lock and not await db.scalar(
        select(Workspace.id)
        .where(
            Workspace.id == workspace_id,
            Workspace.owner_id == owner.id,
            Workspace.archived_at.is_(None),
        )
        .with_for_update()
    ):
        raise AppError(409, "workspace_changed", "Reload the workspace")
    return owner.id


def owned(workspace_id, owner_id):
    return (
        select(WorkspaceContainer, WorkspaceResource)
        .join(WorkspaceResource)
        .where(
            WorkspaceResource.workspace_id == workspace_id,
            WorkspaceContainer.owner_id == owner_id,
        )
    )


@router.get("")
async def overview(
    workspace_id: int,
    principal: CurrentPrincipal,
    db: DbSession,
    response: Response,
    settings: SettingsDep,
) -> CloudOverview:
    owner_id = await active_owner(workspace_id, principal, db)
    response.headers["Cache-Control"] = "no-store"
    status = await containers.status(settings, workspace_id)
    deployments = []
    for item, row in await db.execute(
        owned(workspace_id, owner_id)
        .options(defer(WorkspaceContainer.source))
        .order_by(WorkspaceResource.id)
    ):
        state = "offline" if item.enabled else "stopped"
        if status:
            number, observed = status.states.get(row.id, (0, "stopped"))
            if item.enabled:
                state = observed if number == item.generation else "starting"
            elif observed in ("running", "starting", "busy"):
                state = "stopping"
        plugin = row.kind == "plugin"
        deployments.append(
            Deployment(
                name=row.name,
                kind=row.kind,
                image_id=item.image_id,
                tool=None if plugin else row.content[1:],
                resource_id=row.id,
                manifest=ContainerManifest.model_validate_json(row.content) if plugin else None,
                enabled=item.enabled,
                state=state,
            )
        )
    return CloudOverview(
        online=bool(status), images=status.images if status else [], deployments=deployments
    )


async def check_image(settings, workspace_id, image_id, kind, source):
    status = await containers.status(settings, workspace_id)
    if not status:
        raise AppError(503, "cloud_offline", "The workspace cloud host is offline")
    if not any(i.supports(image_id, kind, source is not None) for i in status.images):
        raise AppError(422, "unknown_image", "Choose an approved image for this workspace")


@router.post("", status_code=201, dependencies=[Depends(require_secure_origin)])
async def create(
    workspace_id: int,
    body: ContainerIn,
    principal: CurrentPrincipal,
    db: DbSession,
    settings: SettingsDep,
) -> ResourceOut:
    owner_id = await active_owner(workspace_id, principal, db, lock=True)
    await check_image(settings, workspace_id, body.image_id, body.kind, body.source)
    content = body.manifest.model_dump_json() if body.manifest else "!" + body.tool
    row = await insert_resource(db, workspace_id, body.name, body.kind, content)
    db.add(
        WorkspaceContainer(
            resource_id=row.id, owner_id=owner_id, image_id=body.image_id, source=body.source
        )
    )
    await db.commit()
    return ResourceOut.model_validate(row)


async def find(db, workspace_id, owner_id, resource_id, *, lock=False):
    query = owned(workspace_id, owner_id).where(WorkspaceResource.id == resource_id)
    pair = (await db.execute(query.with_for_update() if lock else query)).one_or_none()
    if not pair:
        raise AppError(404, "container_not_found", "Container not found")
    return pair


@router.get("/{resource_id}/source", dependencies=[Depends(require_secure_origin)])
async def read_source(
    workspace_id: int,
    resource_id: int,
    principal: CurrentPrincipal,
    db: DbSession,
    response: Response,
) -> str | None:
    owner_id = await active_owner(workspace_id, principal, db)
    item, _ = await find(db, workspace_id, owner_id, resource_id)
    response.headers["Cache-Control"] = "no-store"
    return item.source


@router.put("/{resource_id}", status_code=204)
async def switch(
    workspace_id: int,
    resource_id: int,
    body: Switch,
    principal: CurrentPrincipal,
    db: DbSession,
    settings: SettingsDep,
) -> None:
    owner_id = await active_owner(workspace_id, principal, db, lock=True)
    item, row = await find(db, workspace_id, owner_id, resource_id, lock=True)
    if body.enabled and not item.enabled:
        await check_image(settings, workspace_id, item.image_id, row.kind, item.source)
        item.generation += 1
    item.enabled = body.enabled
    await db.commit()


@router.post("/{resource_id}/test", dependencies=[Depends(require_secure_origin)])
async def test_run(
    workspace_id: int,
    resource_id: int,
    body: Sample,
    principal: CurrentPrincipal,
    db: DbSession,
    settings: SettingsDep,
) -> dict:
    owner_id = await active_owner(workspace_id, principal, db)
    item, row = await find(db, workspace_id, owner_id, resource_id)
    if not item.enabled:
        raise AppError(409, "container_stopped", "Start the container first")
    args = {}
    if row.kind == "plugin":
        args = {"text": body.text}
    elif row.kind == "mcp_search":
        args = {"query": body.text, "limit": 5}
    try:
        return await containers.HostedTool(settings, workspace_id, row.id).invoke(args)
    except containers.CloudError:
        raise AppError(
            502, "container_failed", "Check the program, output and runtime limits"
        ) from None
