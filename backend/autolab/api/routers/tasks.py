"""Tasks and reusable workspace resources."""

from typing import Annotated

from fastapi import APIRouter, Query, Request, status
from sqlalchemy import func, select

from autolab.api.deps import CurrentPrincipal, DbSession, SettingsDep
from autolab.api.routers.operations import request_control
from autolab.api.schemas.tasks import (
    InputPreviewOut,
    OriginOut,
    PipelineInputOut,
    PlanStepOut,
    ResourceIn,
    ResourceOut,
    TaskDetailOut,
    TaskIn,
    TaskOut,
    TaskStepOut,
    TaskUpdate,
)
from autolab.db.models import Publication, TaskOrigin, TaskStep, WorkRevision
from autolab.db.models.enums import TaskStatus
from autolab.errors import AppError
from autolab.operations import ListModules, ModuleCatalog
from autolab.services import catalog, research, resources
from autolab.services import tasks as tasks_service
from autolab.services.permissions import (
    load_access,
    require_not_archived,
    require_owner,
    require_task_editor,
)
from autolab.services.tasks import TaskView

router = APIRouter(tags=["tasks"])


def task_out(view: TaskView) -> TaskOut:
    task = view.task
    return TaskOut(
        id=task.id,
        workspace_id=task.workspace_id,
        title=task.title,
        input=task.input,
        status=task.status,
        pipeline_name=view.pipeline_name,
        pipeline_version=view.version_name,
        pipeline_version_id=task.pipeline_version_id,
        provider_id=view.provider_id,
        model_id=task.model_id,
        created_by=task.created_by,
        reviewer_id=task.reviewer_id,
        created_at=task.created_at,
        started_at=task.started_at,
        finished_at=task.finished_at,
    )


@router.get("/workspaces/{workspace_id}/pipelines/{pipeline_id}/inputs")
async def preview_inputs(
    workspace_id: int,
    pipeline_id: int,
    principal: CurrentPrincipal,
    db: DbSession,
    settings: SettingsDep,
    pipeline_version_id: int | None = None,
    draft_id: int | None = None,
    source: research.Source | None = None,
) -> InputPreviewOut:
    access = await load_access(db, workspace_id, principal.user)
    require_task_editor(access)
    pinned = None
    if source:
        if draft_id is not None:
            raise AppError(422, "validation_error", "Choose a draft or a source")
        pinned, _ = await research.validate_source(
            db, access, source, pipeline_id, pipeline_version_id, settings
        )
    pipeline, options = await tasks_service.preview_inputs(
        db, access, pipeline_id, settings, pipeline_version_id, draft_id, pinned
    )
    return InputPreviewOut(
        format=pipeline.format,
        inputs=[
            PipelineInputOut(
                kind=slot.kind,
                name=slot.resource or (None if slot.kind.startswith("mcp_") else key),
                required=slot.required,
                max_chars=slot.max_chars if slot.kind in ("skill", "context") else None,
                steps=[
                    step.id
                    for step in pipeline.steps
                    if key in step.skills or key in step.context or key in step.tools
                ],
                choices=options[key],
            )
            for key, slot in pipeline.inputs.items()
        ],
    )


@router.get("/workspaces/{workspace_id}/tasks")
async def list_tasks(
    workspace_id: int,
    principal: CurrentPrincipal,
    db: DbSession,
    status: TaskStatus | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[TaskOut]:
    access = await load_access(db, workspace_id, principal.user)
    views = await tasks_service.list_tasks(db, access, status, limit, offset)
    return [task_out(v) for v in views]


@router.post("/workspaces/{workspace_id}/tasks", status_code=status.HTTP_201_CREATED)
async def create_task(
    workspace_id: int,
    body: TaskIn,
    principal: CurrentPrincipal,
    db: DbSession,
    settings: SettingsDep,
) -> TaskOut:
    access = await load_access(db, workspace_id, principal.user)
    require_task_editor(access)
    pinned = None
    origin = None
    if body.based_on_publication_id is not None:
        if body.origin:
            raise AppError(422, "validation_error", "Choose either a method or a publication")
        origin = await research.follow_up(db, settings, access, body.based_on_publication_id)
    elif body.origin:
        pinned, origin = await research.validate_source(
            db,
            access,
            body.origin.source,
            body.pipeline_id,
            body.pipeline_version_id,
            settings,
            body.origin,
        )
    view = await tasks_service.create_task(
        db,
        access,
        title=body.title,
        input=body.input,
        pipeline_id=body.pipeline_id,
        expected=body.pipeline_version_id,
        pinned=pinned,
        origin=origin,
        provider_id=body.provider_id,
        model_id=body.model_id,
        reviewer_id=body.reviewer_id,
        settings=settings,
        resource_ids=body.resource_ids,
        reviewer_given="reviewer_id" in body.model_fields_set,
    )
    return task_out(view)


@router.get("/tasks/{task_id}")
async def get_task(
    task_id: int, request: Request, principal: CurrentPrincipal, db: DbSession
) -> TaskDetailOut:
    view, access = await tasks_service.load_task(db, task_id, principal.user)
    selection = []
    if access.can_edit_tasks:
        selection = await catalog.task_models(
            db, view.task.workspace_id, model_id=view.task.model_id
        )
    steps = await tasks_service.list_steps(db, task_id)
    plan = await tasks_service.pipeline_plan(db, view.task.pipeline_version_id)
    revision = await db.scalar(
        select(func.max(WorkRevision.revision)).where(WorkRevision.task_id == task_id)
    )
    publication_id = await db.scalar(select(Publication.id).where(Publication.work_id == task_id))
    model_ok = True
    if view.task.status in (TaskStatus.DRAFT, TaskStatus.IN_REVIEW):
        try:
            await tasks_service.check_model(db, view.task.model_id, view.task.workspace_id)
        except AppError:
            model_ok = False
    attached = await resources.attached(db, task_id)
    invalid_id = (
        tasks_service.invalid_plugin(view.task, attached)
        if view.task.status == TaskStatus.DRAFT
        else None
    )
    allowed, blocked = tasks_service.task_actions(
        access, view.task, publication_id, revision, model_ok, invalid_id is not None
    )
    wait_reason = None
    if view.task.status in (TaskStatus.QUEUED, TaskStatus.RUNNING):
        wait_reason = await request.app.state.dispatcher.wait_reason(task_id)
    row = await db.get(TaskOrigin, task_id)
    origin = None
    if row:
        source = None
        if row.publication_id:
            source = f"publication:{row.publication_id}"
        elif row.source_task_id:
            source = f"work:{row.source_task_id}"
        origin = OriginOut(source=source, revision=row.revision, sha256=row.sha256)
    return TaskDetailOut(
        origin=origin,
        allowed_actions=allowed,
        blocked_actions=blocked,
        work_revision=revision,
        publication_id=publication_id,
        wait_reason=wait_reason,
        queued_at=view.task.queued_at,
        failure_code=view.task.failure_code,
        failure_resource_id=invalid_id or view.task.failure_resource_id,
        **task_out(view).model_dump(),
        provider_name=selection[0][1] if selection else None,
        model_name=selection[0][0].name if selection else None,
        resources=[ResourceOut.model_validate(r) for r in attached],
        plan=[PlanStepOut(step_id=p.step_id, kind=p.kind) for p in plan.steps],
        steps=[step_out(s, plan) for s in steps],
    )


def step_out(step: TaskStep, plan: tasks_service.Plan) -> TaskStepOut:
    out = TaskStepOut.model_validate(step)
    named = plan.step_at(step.step_index)
    if named is not None:
        out.step_id, out.kind = named.step_id, named.kind
    return out


@router.patch("/tasks/{task_id}")
async def update_task(
    task_id: int,
    body: TaskUpdate,
    principal: CurrentPrincipal,
    db: DbSession,
    settings: SettingsDep,
) -> TaskOut:
    changes = body.model_dump(include=body.model_fields_set)
    for field in ("title", "input", "provider_id", "model_id", "resource_ids"):
        if field in changes and changes[field] is None:
            raise AppError(422, "validation_error", f"{field} cannot be null")
    view, access = await tasks_service.load_task(db, task_id, principal.user)
    return task_out(await tasks_service.update_task(db, view, access, changes, settings))


@router.post("/tasks/{task_id}/queue")
async def queue(
    task_id: int, request: Request, principal: CurrentPrincipal, db: DbSession
) -> TaskOut:
    view, access = await tasks_service.load_task(db, task_id, principal.user)
    result = await tasks_service.queue(db, view, access)
    request.app.state.dispatcher.committed(result.task)
    return task_out(result)


@router.post("/tasks/{task_id}/cancel")
async def cancel(
    task_id: int, request: Request, principal: CurrentPrincipal, db: DbSession
) -> TaskOut:
    view, access = await tasks_service.load_task(db, task_id, principal.user)
    result = await tasks_service.cancel(db, view, access)
    request.app.state.dispatcher.committed(result.task)
    return task_out(result)


@router.delete("/tasks/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_task(task_id: int, principal: CurrentPrincipal, db: DbSession) -> None:
    view, access = await tasks_service.load_task(db, task_id, principal.user)
    await tasks_service.delete_task(db, view, access)


@router.get("/workspaces/{workspace_id}/resources")
async def list_resources(
    workspace_id: int, principal: CurrentPrincipal, db: DbSession, settings: SettingsDep
) -> list[ResourceOut]:
    access = await load_access(db, workspace_id, principal.user)
    return [ResourceOut.model_validate(r) for r in await resources.available(db, access, settings)]


@router.post("/workspaces/{workspace_id}/resources", status_code=201)
async def add_resource(
    workspace_id: int,
    body: ResourceIn,
    principal: CurrentPrincipal,
    db: DbSession,
    settings: SettingsDep,
) -> ResourceOut:
    access = await load_access(db, workspace_id, principal.user)
    if body.kind.startswith("mcp_"):
        require_owner(access)
        require_not_archived(access)
        modules = await request_control(
            settings, ListModules(workspace_id=workspace_id), ModuleCatalog
        )
        if not any(m.alias == body.content and m.kind == body.kind for m in modules.modules):
            raise AppError(422, "unknown_module", "Select an approved tool for this workspace")
    row = await resources.create(db, access, **body.model_dump())
    return ResourceOut.model_validate(row)


@router.delete("/workspaces/{workspace_id}/resources/{resource_id}", status_code=204)
async def remove_resource(
    workspace_id: int, resource_id: int, principal: CurrentPrincipal, db: DbSession
) -> None:
    access = await load_access(db, workspace_id, principal.user)
    await resources.remove(db, access, resource_id)
