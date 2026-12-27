"""Workspace resources are immutable. A new version gets a new name and ID."""

import re

from sqlalchemy import delete, or_, select, tuple_
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from autolab import containers
from autolab.config import Settings
from autolab.db.models.tasks import (
    TaskResource,
    WorkspaceContainer,
    WorkspaceMcpServer,
    WorkspaceResource,
)
from autolab.errors import AppError
from autolab.services.permissions import (
    WorkspaceAccess,
    lock_workspace,
    require_inside,
    require_not_archived,
    require_owner,
    require_task_editor,
)
from autolab.services.plugins import Manifest, parse_manifest
from autolab_engine.pipelines import PipelineFile


async def connected(db: AsyncSession, workspace_id: int, settings: Settings):
    """Match the current start request, including after a quick stop and restart."""
    active = await db.scalar(
        select(WorkspaceContainer.resource_id)
        .join(WorkspaceResource)
        .where(WorkspaceResource.workspace_id == workspace_id, WorkspaceContainer.enabled)
    )
    status = await containers.status(settings, workspace_id) if active else None
    ready = []
    if status:
        ready = [
            (rid, generation)
            for rid, (generation, state) in status.states.items()
            if state in ("running", "ready", "busy")
        ]
    unavailable = select(WorkspaceContainer.resource_id).where(
        ~WorkspaceContainer.enabled
        | tuple_(WorkspaceContainer.resource_id, WorkspaceContainer.generation).not_in(ready)
    )
    return ~WorkspaceResource.id.in_(unavailable) & or_(
        WorkspaceResource.kind.not_in(["mcp_search", "mcp_context"]),
        ~WorkspaceResource.content.startswith("@"),
        WorkspaceResource.id.in_(select(WorkspaceMcpServer.resource_id)),
    )


async def available(
    db: AsyncSession, access: WorkspaceAccess, settings: Settings
) -> list[WorkspaceResource]:
    require_inside(access)
    return list(
        await db.scalars(
            select(WorkspaceResource)
            .where(
                WorkspaceResource.workspace_id == access.workspace.id,
                await connected(db, access.workspace.id, settings),
            )
            .order_by(WorkspaceResource.name)
        )
    )


async def create(
    db: AsyncSession, access: WorkspaceAccess, *, name: str, kind: str, content: str
) -> WorkspaceResource:
    access = await lock_workspace(db, access)
    require_task_editor(access)
    require_not_archived(access)
    if kind.startswith("mcp_"):
        require_owner(access)
        if not re.fullmatch(r"[a-z][a-z0-9_.-]{0,62}", content):
            raise AppError(422, "validation_error", "Use a module alias, never a URL or token")
    if kind == "plugin":
        require_owner(access)
        try:
            Manifest.model_validate_json(content)
        except ValueError:
            raise AppError(422, "invalid_plugin", "Check the plugin manifest") from None
    row = await insert_resource(db, access.workspace.id, name, kind, content)
    await db.commit()
    return row


async def insert_resource(
    db: AsyncSession, workspace_id: int, name: str, kind: str, content: str
) -> WorkspaceResource:
    row = await db.scalar(
        insert(WorkspaceResource)
        .values(workspace_id=workspace_id, name=name, kind=kind, content=content)
        .on_conflict_do_nothing()
        .returning(WorkspaceResource)
    )
    if row is None:
        raise AppError(409, "resource_exists", "This resource name is in use")
    return row


async def attach(
    db: AsyncSession,
    workspace_id: int,
    task_id: int,
    ids: list[int],
    pipeline: PipelineFile,
    settings: Settings,
    *,
    replace: bool = False,
) -> None:
    selected = list(
        await db.scalars(
            select(WorkspaceResource)
            .where(
                WorkspaceResource.workspace_id == workspace_id,
                WorkspaceResource.id.in_(ids),
                await connected(db, workspace_id, settings) if ids else False,
            )
            .with_for_update(read=True, key_share=True)
        )
    )
    if len(selected) != len(ids) or sum(r.kind == "mcp_search" for r in selected) > 1:
        raise AppError(
            422,
            "invalid_resources",
            "Choose distinct workspace resources and at most one search module",
        )
    if pipeline.format != 2 and any(row.kind == "plugin" for row in selected):
        raise AppError(422, "invalid_resources", "Plugins require a step-scoped context input")
    if pipeline.format == 2:
        try:
            bind_resources(pipeline, selected)
        except ValueError as exc:
            raise AppError(422, "invalid_resources", str(exc)) from exc
    if replace:
        await db.execute(delete(TaskResource).where(TaskResource.task_id == task_id))
    db.add_all(
        TaskResource(workspace_id=workspace_id, task_id=task_id, resource_id=r.id) for r in selected
    )


async def attached(db: AsyncSession, task_id: int) -> list[WorkspaceResource]:
    return list(
        await db.scalars(
            select(WorkspaceResource)
            .join(TaskResource)
            .where(TaskResource.task_id == task_id)
            .order_by(WorkspaceResource.id)
        )
    )


def match_input(pipeline: PipelineFile, row: WorkspaceResource) -> str:
    """Use the same name, version and length checks in preview and on save."""
    if row.kind == "plugin":
        manifest = parse_manifest(row.content)
        keys = [
            key
            for key, slot in pipeline.inputs.items()
            if slot.kind == "context"
            and (slot.resource or key) == manifest.input
            and manifest.max_chars <= slot.max_chars
        ]
        if len(keys) != 1:
            raise ValueError("No matching context input for plugin")
        return keys[0]
    matches = [
        key
        for key, slot in pipeline.inputs.items()
        if slot.kind == row.kind
        and (
            (slot.resource is None and slot.kind.startswith("mcp_"))
            or re.fullmatch(re.escape(slot.resource or key) + r"(?: v[1-9][0-9]*)?", row.name)
        )
    ]
    if len(matches) != 1:
        raise ValueError(f"Unmatched or duplicate workspace input '{row.name}'")
    key = matches[0]
    if row.kind in ("context", "skill") and (
        not row.content.strip() or len(row.content) > pipeline.inputs[key].max_chars
    ):
        raise ValueError(f"Empty or oversized input '{key}'")
    return key


def bind_resources(
    pipeline: PipelineFile, selected: list[WorkspaceResource]
) -> dict[str, WorkspaceResource]:
    """Library installations have a version suffix. Never infer a text slot by kind."""
    bound = {}
    for row in selected:
        key = match_input(pipeline, row)
        if key in bound:
            raise ValueError(f"Unmatched or duplicate workspace input '{row.name}'")
        bound[key] = row
    for key, slot in pipeline.inputs.items():
        if slot.required and key not in bound:
            raise ValueError(f"Missing required input '{key}'")
    return bound


async def remove(db: AsyncSession, access: WorkspaceAccess, resource_id: int) -> None:
    """Only unused copies can be removed. Lock against concurrent task attachments."""
    access = await lock_workspace(db, access)
    require_owner(access)
    require_not_archived(access)
    row = await db.scalar(
        select(WorkspaceResource)
        .where(
            WorkspaceResource.workspace_id == access.workspace.id,
            WorkspaceResource.id == resource_id,
        )
        .with_for_update()
    )
    if row is None:
        raise AppError(404, "resource_not_found", "Workspace resource not found")
    container = await db.get(WorkspaceContainer, row.id)
    if container and container.enabled:
        raise AppError(409, "container_enabled", "Stop the container first")
    if await db.get(WorkspaceMcpServer, row.id):
        raise AppError(409, "mcp_connected", "Disconnect the server first")
    if await db.scalar(select(TaskResource.task_id).where(TaskResource.resource_id == row.id)):
        raise AppError(409, "resource_in_use", "A task still uses this resource")
    await db.delete(row)
    await db.commit()
