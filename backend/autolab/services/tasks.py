"""Tasks: create, list, edit, queue, cancel, delete.

The API dispatches after commit. Status changes allowed here:
    draft -> queued (queue)
    queued / running / in_review -> cancelled (cancel)
The coordinator and reviews move a task further (later steps).
"""

import logging
from dataclasses import dataclass, replace
from datetime import UTC, datetime
from functools import lru_cache
from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from autolab.config import Settings
from autolab.control.runner import rerun_start
from autolab.db.models import (
    Membership,
    Model,
    Pipeline,
    PipelineVersion,
    Task,
    TaskOrigin,
    TaskStep,
    User,
)
from autolab.db.models.enums import TaskStatus
from autolab.errors import AppError
from autolab.recovery import cancel_steps
from autolab.services import activity, resources
from autolab.services.gateways import visible_provider
from autolab.services.permissions import (
    WorkspaceAccess,
    can_review,
    load_access,
    lock_workspace,
    require_inside,
    require_not_archived,
    require_task_editor,
)
from autolab.services.plugins import Manifest, parse_manifest
from autolab_engine.pipelines import PipelineError, PipelineFile, load_pipeline
from autolab_engine.pipelines import file_hash as hash_file

log = logging.getLogger(__name__)

CANCELLABLE = {TaskStatus.QUEUED, TaskStatus.RUNNING, TaskStatus.IN_REVIEW}


@dataclass(frozen=True)
class TaskView:
    """A task with the names a client needs to show it."""

    task: Task
    pipeline_name: str
    version_name: str
    provider_id: int


def task_not_found(task_id: int) -> AppError:
    return AppError(404, "task_not_found", f"Task {task_id} not found")


def _view_query():
    return (
        select(Task, Pipeline.name, PipelineVersion.version_name, Model.provider_id)
        .join(Model, Model.id == Task.model_id)
        .join(PipelineVersion, PipelineVersion.id == Task.pipeline_version_id)
        .join(Pipeline, Pipeline.id == PipelineVersion.pipeline_id)
    )


async def load_task(
    db: AsyncSession, task_id: int, user: User | None
) -> tuple[TaskView, WorkspaceAccess]:
    """A task and the user's rights in its workspace. 404 for people who
    may not see tasks there (also in public workspaces: only works are
    public)."""
    row = (await db.execute(_view_query().where(Task.id == task_id))).first()
    if row is None:
        raise task_not_found(task_id)
    task = row.Task
    try:
        access = await load_access(db, task.workspace_id, user)
    except AppError:
        raise task_not_found(task_id) from None
    if not access.can_see_inside:
        raise task_not_found(task_id)
    return TaskView(*row), access


async def list_tasks(
    db: AsyncSession,
    access: WorkspaceAccess,
    status: TaskStatus | None,
    limit: int,
    offset: int,
) -> list[TaskView]:
    require_inside(access)
    query = _view_query().where(Task.workspace_id == access.workspace.id)
    if status is not None:
        query = query.where(Task.status == status)
    # Uses the index on (workspace_id, created_at DESC).
    query = query.order_by(Task.created_at.desc(), Task.id.desc()).limit(limit).offset(offset)
    return [TaskView(*row) for row in await db.execute(query)]


@dataclass(frozen=True)
class PlanStep:
    step_id: str
    kind: str


@dataclass(frozen=True)
class Plan:
    steps: tuple[PlanStep, ...]
    rerun_start: int  # where a revision after a rejected review starts

    def step_at(self, step_index: int) -> PlanStep | None:
        """The step of a task_steps row. Rows 0..n-1 are the pipeline
        steps; each revision adds the steps from rerun_start to the end
        (the same mapping as the coordinator, runner.step_rows)."""
        n = len(self.steps)
        if step_index < n:
            return self.steps[step_index]
        tail = n - self.rerun_start
        if tail <= 0:
            return None
        return self.steps[self.rerun_start + (step_index - n) % tail]


def _definition(file_path: str, file_hash: str) -> PipelineFile:
    """Immutable version. The coordinator also verifies its hash before execution."""
    if hash_file(Path(file_path)) != file_hash:
        raise PipelineError("Pipeline hash mismatch")
    return load_pipeline(Path(file_path))


@lru_cache(maxsize=64)
def _read_plan(file_path: str, file_hash: str) -> Plan:
    """A version file never changes (its hash is in the DB), so the plan
    can be cached by path and hash."""
    pipeline = _definition(file_path, file_hash)
    steps = tuple(PlanStep(step.id, step.kind) for step in pipeline.steps)
    return Plan(steps, rerun_start(pipeline))


async def pipeline_plan(db: AsyncSession, version_id: int) -> Plan:
    """All steps of a pipeline version, also those that have not run yet.
    Empty if the file cannot be read (the task page still works)."""
    version = await db.get(PipelineVersion, version_id)
    if version is None:
        return Plan((), 0)
    try:
        return _read_plan(version.file_path, version.file_hash)
    except (PipelineError, OSError) as exc:
        log.warning("Cannot read the plan of pipeline version %s: %s", version_id, exc)
        return Plan((), 0)


async def list_steps(db: AsyncSession, task_id: int) -> list[TaskStep]:
    query = select(TaskStep).where(TaskStep.task_id == task_id).order_by(TaskStep.step_index)
    return list(await db.scalars(query))


async def _newest_version(
    db: AsyncSession, pipeline_id: int, expected: int | None = None
) -> PipelineVersion:
    version = await db.scalar(
        select(PipelineVersion)
        .where(PipelineVersion.pipeline_id == pipeline_id)
        .order_by(PipelineVersion.version_code.desc())
        .limit(1)
    )
    if version is None:
        exists = await db.get(Pipeline, pipeline_id)
        if exists is None:
            raise AppError(404, "pipeline_not_found", f"Pipeline {pipeline_id} not found")
        raise AppError(
            409, "pipeline_has_no_versions", f"Pipeline {exists.name} has no versions yet"
        )
    if expected is not None and version.id != expected:
        raise AppError(409, "pipeline_changed", "Check the inputs for the new pipeline version")
    return version


def task_definition(version: PipelineVersion) -> PipelineFile:
    try:
        return _definition(version.file_path, version.file_hash)
    except (PipelineError, OSError) as exc:
        raise AppError(409, "pipeline_unavailable", "Cannot load pipeline definition") from exc


async def preview_inputs(
    db: AsyncSession,
    access: WorkspaceAccess,
    pipeline_id: int,
    settings: Settings,
    expected: int | None = None,
    draft_id: int | None = None,
    pinned: PipelineVersion | None = None,
) -> tuple[PipelineFile, dict[str, list[int]]]:
    """Read only. Show compatible choices without running steps or calling tools."""
    require_task_editor(access)
    require_not_archived(access)
    if pinned is not None:
        version = pinned
    elif draft_id is None:
        version = await _newest_version(db, pipeline_id, expected)
    else:
        version = await db.scalar(
            select(PipelineVersion)
            .join(Task, Task.pipeline_version_id == PipelineVersion.id)
            .where(
                Task.id == draft_id,
                Task.workspace_id == access.workspace.id,
                Task.status == TaskStatus.DRAFT,
                PipelineVersion.pipeline_id == pipeline_id,
                PipelineVersion.id == expected,
            )
        )
        if not version:
            raise AppError(409, "task_not_draft", "Reload the draft and check its version")
    pipeline = task_definition(version)
    options: dict[str, list[int]] = {key: [] for key in pipeline.inputs}
    if pipeline.format == 2:
        for row in await resources.available(db, access, settings):
            try:
                key = resources.match_input(pipeline, row)
            except ValueError:
                continue
            options[key].append(row.id)
    return pipeline, options


async def check_model(
    db: AsyncSession, model_id: int, workspace_id: int, provider_id: int | None = None
) -> int:
    model = await db.scalar(
        select(Model).where(Model.id == model_id, visible_provider(workspace_id))
    )
    if model is None:
        raise AppError(404, "model_not_found", f"Model {model_id} not found")
    if provider_id is not None and model.provider_id != provider_id:
        raise AppError(422, "model_provider_mismatch", "Choose a model from the selected provider")
    if not model.available:
        raise AppError(409, "model_unavailable", f"Model {model.name} is not available")
    return model.provider_id


async def _check_reviewer(db: AsyncSession, access: WorkspaceAccess, user_id: int | None) -> None:
    """The reviewer must be the owner or a member of the workspace."""
    if user_id is None or user_id == access.workspace.owner_id:
        return
    is_member = await db.scalar(
        select(Membership.user_id).where(
            Membership.workspace_id == access.workspace.id, Membership.user_id == user_id
        )
    )
    if is_member is None:
        raise AppError(409, "reviewer_not_member", f"User {user_id} is not in this workspace")


async def create_task(
    db: AsyncSession,
    access: WorkspaceAccess,
    *,
    title: str,
    input: str,
    pipeline_id: int,
    provider_id: int,
    model_id: int,
    reviewer_id: int | None,
    reviewer_given: bool,
    settings: Settings,
    resource_ids: list[int] | None = None,
    expected: int | None = None,
    pinned: PipelineVersion | None = None,
    origin: TaskOrigin | None = None,
) -> TaskView:
    """Only reproduction drafts keep an earlier version. Reviewer = the creator
    unless another one is given."""
    access = await lock_workspace(db, access)
    require_task_editor(access)
    user = access.user
    assert user is not None  # require_task_editor needs a logged-in user
    version = pinned or await _newest_version(db, pipeline_id, expected)
    await check_model(db, model_id, access.workspace.id, provider_id)
    if not reviewer_given:
        reviewer_id = user.id
    await _check_reviewer(db, access, reviewer_id)

    task = Task(
        workspace_id=access.workspace.id,
        pipeline_version_id=version.id,
        model_id=model_id,
        title=title,
        input=input,
        created_by=user.id,
        reviewer_id=reviewer_id,
    )
    db.add(task)
    if origin is not None:
        await db.flush()
        origin.task_id = task.id
        db.add(origin)
    definition = task_definition(version)
    if resource_ids or definition.inputs:
        await db.flush()
        await resources.attach(
            db, task.workspace_id, task.id, resource_ids or [], definition, settings
        )
    await db.commit()
    await db.refresh(task)
    pipeline = await db.get(Pipeline, pipeline_id)
    return TaskView(task, pipeline.name, version.version_name, provider_id)


async def update_task(
    db: AsyncSession, view: TaskView, access: WorkspaceAccess, changes: dict, settings: Settings
) -> TaskView:
    """Text, resources and model only while the task is a draft; the
    reviewer until the task is done or cancelled."""
    access = await lock_workspace(db, access)
    require_task_editor(access)
    task = await lock_task(db, view.task.id)
    if ("provider_id" in changes) != ("model_id" in changes):
        raise AppError(422, "model_provider_mismatch", "Send both provider_id and model_id")
    content = {"title", "input", "model_id", "resource_ids"} & changes.keys()
    if content and task.status != TaskStatus.DRAFT:
        raise AppError(409, "task_not_draft", "Only a draft can be edited")
    if "reviewer_id" in changes:
        if task.status in (TaskStatus.DONE, TaskStatus.CANCELLED, TaskStatus.FAILED):
            raise AppError(409, "task_finished", "The task is finished")
        await _check_reviewer(db, access, changes["reviewer_id"])
    if "model_id" in changes:
        provider = await check_model(
            db, changes["model_id"], task.workspace_id, changes["provider_id"]
        )
        view = replace(view, provider_id=provider)
        changes = {key: value for key, value in changes.items() if key != "provider_id"}
    if "resource_ids" in changes:
        definition = task_definition(await db.get(PipelineVersion, task.pipeline_version_id))
        await resources.attach(
            db,
            task.workspace_id,
            task.id,
            changes.pop("resource_ids"),
            definition,
            settings,
            replace=True,
        )
    for field, value in changes.items():
        setattr(task, field, value)
    await db.commit()
    return view


def invalid_plugin(task: Task, attached) -> int | None:
    for resource in attached:
        if resource.kind == "plugin":
            manifest = parse_manifest(resource.content)
            if isinstance(manifest, Manifest) and not manifest.run(task.input):
                return resource.id
    return None


def task_actions(
    access: WorkspaceAccess,
    task: Task,
    publication_id: int | None,
    revision: int | None,
    model_ok: bool,
    invalid_input: bool,
):
    editor = access.can_edit_tasks
    reviewer = can_review(access, task.reviewer_id)
    status = task.status
    rules = {
        "edit": (editor, status == TaskStatus.DRAFT),
        "queue": (editor, status == TaskStatus.DRAFT),
        "cancel": (editor, status in CANCELLABLE),
        "delete": (editor, status != TaskStatus.RUNNING),
        "assign": (
            editor,
            status not in (TaskStatus.DONE, TaskStatus.CANCELLED, TaskStatus.FAILED),
        ),
        "accept": (reviewer, status == TaskStatus.IN_REVIEW),
        "reject": (reviewer, status == TaskStatus.IN_REVIEW),
        "publish": (access.is_owner, status == TaskStatus.DONE),
        "copy": (editor, status == TaskStatus.FAILED),
    }
    blocked = {}
    for action, (permission, valid) in rules.items():
        if access.is_archived:
            blocked[action] = "workspace_archived"
        elif not permission:
            blocked[action] = "forbidden"
        elif not valid:
            blocked[action] = "task_status"
        elif publication_id and action in ("delete", "publish"):
            blocked[action] = "task_published"
        elif not revision and action in ("accept", "reject", "publish"):
            blocked[action] = "work_unavailable"
        elif invalid_input and action == "queue":
            blocked[action] = "plugin_input"
        elif not model_ok and action in ("queue", "reject"):
            blocked[action] = "model_unavailable"
    return [action for action in rules if action not in blocked], blocked


async def lock_task(db: AsyncSession, task_id: int) -> Task:
    """Reload under lock before deciding on a transition from a request snapshot."""
    task = await db.get(Task, task_id, populate_existing=True, with_for_update=True)
    if task is None:
        raise task_not_found(task_id)
    return task


async def queue(db: AsyncSession, view: TaskView, access: WorkspaceAccess) -> TaskView:
    access = await lock_workspace(db, access)
    require_task_editor(access)
    await lock_task(db, view.task.id)
    if view.task.status != TaskStatus.DRAFT:
        raise AppError(409, "task_not_draft", "Only a draft can be queued")
    if invalid_plugin(view.task, await resources.attached(db, view.task.id)) is not None:
        raise AppError(
            422, "plugin_input", "Provide input matching the plugin. Headings start with #."
        )
    provider = await check_model(db, view.task.model_id, view.task.workspace_id)
    view = replace(view, provider_id=provider)
    view.task.status = TaskStatus.QUEUED
    view.task.queued_at = datetime.now(UTC)
    await db.commit()
    return view


async def cancel(db: AsyncSession, view: TaskView, access: WorkspaceAccess) -> TaskView:
    """The coordinator sees the new status before its next step and stops."""
    access = await lock_workspace(db, access)
    require_task_editor(access)
    await lock_task(db, view.task.id)
    if view.task.status not in CANCELLABLE:
        raise AppError(
            409, "task_not_cancellable", f"A {view.task.status} task cannot be cancelled"
        )
    await cancel_steps(db, view.task.id)
    view.task.status = TaskStatus.CANCELLED
    view.task.finished_at = func.now()
    await db.commit()
    await db.refresh(view.task)
    return view


async def delete_task(db: AsyncSession, view: TaskView, access: WorkspaceAccess) -> None:
    """Steps, calls, reviews and the work go with it (CASCADE). A
    published work blocks the delete (RESTRICT)."""
    access = await lock_workspace(db, access)
    require_task_editor(access)
    task = await lock_task(db, view.task.id)
    if task.status == TaskStatus.RUNNING:
        raise AppError(409, "task_running", "Cancel the task first")
    try:
        await db.delete(task)
        await db.flush()
    except IntegrityError as exc:
        await db.rollback()
        raise AppError(
            409,
            "task_published",
            "The work of this task is published; remove the publication first",
        ) from exc
    activity.record(
        db,
        "task_deleted",
        actor=access.user,
        workspace_id=access.workspace.id,
        target_type="task",
        target_id=task.id,
        target_label=task.title,
    )
    await db.commit()
