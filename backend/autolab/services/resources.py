"""Workspace resources are append-only. A new version gets a new name and ID."""

import re

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from autolab.db.models.tasks import TaskResource, WorkspaceResource
from autolab.errors import AppError
from autolab.services.permissions import (
    WorkspaceAccess,
    require_inside,
    require_not_archived,
    require_owner,
    require_task_editor,
)
from autolab_engine.pipelines import PipelineFile


async def available(db: AsyncSession, access: WorkspaceAccess) -> list[WorkspaceResource]:
    require_inside(access)
    return list(
        await db.scalars(
            select(WorkspaceResource)
            .where(WorkspaceResource.workspace_id == access.workspace.id)
            .order_by(WorkspaceResource.name)
        )
    )


async def create(
    db: AsyncSession, access: WorkspaceAccess, *, name: str, kind: str, content: str
) -> WorkspaceResource:
    require_task_editor(access)
    require_not_archived(access)
    if kind.startswith("mcp_"):
        require_owner(access)
        if not re.fullmatch(r"[a-z][a-z0-9_.-]{0,62}", content):
            raise AppError(422, "validation_error", "Use a module alias, never a URL or token")
    row = await db.scalar(
        insert(WorkspaceResource)
        .values(workspace_id=access.workspace.id, name=name, kind=kind, content=content)
        .on_conflict_do_nothing()
        .returning(WorkspaceResource)
    )
    if row is None:
        raise AppError(409, "resource_exists", "This resource name is in use")
    await db.commit()
    return row


async def attach(
    db: AsyncSession, workspace_id: int, task_id: int, ids: list[int], pipeline: PipelineFile
) -> None:
    selected = list(
        await db.scalars(
            select(WorkspaceResource).where(
                WorkspaceResource.workspace_id == workspace_id, WorkspaceResource.id.in_(ids)
            )
        )
    )
    if len(selected) != len(ids) or sum(r.kind == "mcp_search" for r in selected) > 1:
        raise AppError(
            422,
            "invalid_resources",
            "Choose distinct workspace resources and at most one search module",
        )
    if pipeline.format == 2:
        try:
            bind_resources(pipeline, selected)
        except ValueError as exc:
            raise AppError(422, "invalid_resources", str(exc)) from exc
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
