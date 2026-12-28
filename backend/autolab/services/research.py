"""Public methods, pinned reproduction and independent workspace snapshots."""

import asyncio
import hashlib
import json
from collections.abc import AsyncIterator
from dataclasses import dataclass
from datetime import datetime
from typing import Annotated, Literal

from pydantic import Field, TypeAdapter, ValidationError
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from autolab.config import Settings
from autolab.db.models import (
    AccountGateway,
    Model,
    Pipeline,
    PipelineVersion,
    Publication,
    PublicationFork,
    Publisher,
    Task,
    TaskOrigin,
    User,
    Work,
    Workspace,
    WorkspaceFile,
)
from autolab.db.models.enums import TaskStatus, WorkspaceVisibility
from autolab.db.models.tasks import TaskResource
from autolab.errors import AppError
from autolab.services import files, resources, tasks, works
from autolab.services.permissions import (
    WorkspaceAccess,
    load_access,
    lock_workspace,
    require_inside,
    require_owner,
    workspace_not_found,
)

Source = Annotated[str, Field(pattern=r"^(work|publication):[1-9][0-9]{0,17}$")]


@dataclass(frozen=True)
class Origin:
    source: Source
    revision: Annotated[int, Field(gt=0)]
    sha256: Annotated[str, Field(pattern="^[0-9a-f]{64}$")]


@dataclass(frozen=True)
class SharedText:
    kind: Literal["skill", "context"]
    name: str
    content: str


@dataclass(frozen=True)
class Method:
    origin: Origin
    title: str
    local_only: bool
    pipeline_id: int
    pipeline_version_id: int
    pipeline_name: str
    version_name: str
    pipeline_sha256: str
    steps: list[str]
    model: str | None
    input: str | None
    resource_kinds: list[str]
    shared_text: list[SharedText]
    source_count: int
    quote_count: int


@dataclass(frozen=True)
class Evidence:
    claim: str
    quote: str
    placement: str | None


@dataclass(frozen=True)
class Citation:
    title: str
    location: str
    kind: str
    accessed_at: datetime
    quotes: list[Evidence]


@dataclass(frozen=True)
class SavedWork:
    method: Method
    summary: str | None
    text: str
    sources: list[Citation]


@dataclass(frozen=True)
class SavedArticle:
    id: int
    title: str
    publisher: str
    published_at: datetime
    description: str | None
    text: str
    sources: list[Citation]
    sha256: str


@dataclass(frozen=True)
class Snapshot:
    name: str
    works: list[SavedWork]
    article: SavedArticle | None = None


snapshot_type = TypeAdapter(Snapshot)
work_type = TypeAdapter(SavedWork)


def digest(view: works.WorkView) -> str:
    """Compare content across runs. Local IDs and access times vary between runs."""
    evidence = [
        [item.source.location, [[q.claim, q.quote, q.placement] for q in item.quotes]]
        for item in view.sources
    ]
    content = json.dumps([view.text, evidence], ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha256(content.encode()).hexdigest()


async def public_method(db: AsyncSession, task: Task) -> bool:
    workspace = await db.get(Workspace, task.workspace_id)
    return task.status == TaskStatus.DONE and workspace.visibility == WorkspaceVisibility.PUBLIC


async def resolve(
    db: AsyncSession,
    source: str,
    user: User | None,
    target: int | None = None,
) -> tuple[works.WorkView, str]:
    kind, raw_id = source.split(":")
    key = int(raw_id)
    if kind == "publication":
        article = await db.get(Publication, key)
        if article is None:
            raise AppError(404, "publication_not_found", "Publication not found")
        task = await db.get(Task, article.work_id)
        if task is None or not await public_method(db, task):
            raise AppError(404, "work_not_found", "No public method")
        title = article.title
    else:
        task = await db.get(Task, key)
        if task is None:
            raise works.work_not_found(key)
        # A private reference must never travel to a different workspace.
        try:
            await load_access(
                db, task.workspace_id, user if target in (None, task.workspace_id) else None
            )
        except AppError:
            raise works.work_not_found(key) from None
        title = task.title
    if task is None or task.status != TaskStatus.DONE:
        raise works.work_not_found(key)
    revision = await works.latest_work(db, task.id)
    if revision is None:
        raise works.work_not_found(key)
    return await works.work_content(db, task, revision), title


async def describe(db: AsyncSession, source: str, view: works.WorkView, title: str) -> Method:
    task = view.task
    version = await db.get(PipelineVersion, task.pipeline_version_id)
    pipeline = await db.get(Pipeline, version.pipeline_id)
    model = await db.get(Model, task.model_id)
    personal = await db.get(AccountGateway, model.provider_id)
    work = await db.get(Work, task.id)
    plan = await tasks.pipeline_plan(db, version.id)
    attached = await resources.attached(db, task.id)
    shared_ids = (
        set(
            await db.scalars(
                select(TaskResource.resource_id).where(
                    TaskResource.task_id == task.id, TaskResource.shared
                )
            )
        )
        if work.input_shared
        else set()
    )
    return Method(
        origin=Origin(source, view.work.revision, digest(view)),
        title=task.title if work.input_shared else title,
        local_only=source.startswith("work:")
        and (await db.get(Workspace, task.workspace_id)).visibility != WorkspaceVisibility.PUBLIC,
        pipeline_id=pipeline.id,
        pipeline_version_id=version.id,
        pipeline_name=pipeline.name,
        version_name=version.version_name,
        pipeline_sha256=version.file_hash,
        steps=[step.kind for step in plan.steps],
        model=None if personal else model.name,
        input=task.input if work.input_shared else None,
        resource_kinds=[r.kind for r in attached],
        shared_text=[
            SharedText(r.kind, r.name, r.content)
            for r in attached
            if r.id in shared_ids and r.kind in ("skill", "context")
        ],
        source_count=len(view.sources),
        quote_count=sum(len(item.quotes) for item in view.sources),
    )


async def validate_source(
    db: AsyncSession,
    access: WorkspaceAccess,
    source: str,
    pipeline_id: int,
    expected: int | None,
    settings: Settings,
    origin: Origin | None = None,
) -> tuple[PipelineVersion, TaskOrigin | None]:
    kind, key = source.split(":")
    try:
        view, _ = await resolve(db, source, access.user, access.workspace.id)
    except AppError as error:
        # A verified local snapshot outlives removal of the upstream work.
        if kind != "work" or error.code not in ("work_not_found", "work_unavailable"):
            raise
        saved = await snapshot(db, settings, access)
        method = (
            next((w.method for w in saved.works if w.method.origin.source == source), None)
            if saved
            else None
        )
        if not method:
            raise
        version_id = method.pipeline_version_id
        current = method.origin
        linked = False
    else:
        version_id = view.task.pipeline_version_id
        current = Origin(source, view.work.revision, digest(view))
        linked = True

    v = await db.get(PipelineVersion, version_id)
    if not v or v.id != expected or v.pipeline_id != pipeline_id or (origin and origin != current):
        raise AppError(409, "source_changed", "Reload the source and check its version and result")
    if not origin:
        return v, None
    if linked:
        table = Publication if kind == "publication" else Work
        if not await db.get(table, int(key), with_for_update={"read": True, "key_share": True}):
            raise AppError(409, "source_changed", "Source removed")
    return v, TaskOrigin(
        publication_id=int(key) if kind == "publication" else None,
        source_task_id=int(key) if kind == "work" and linked else None,
        revision=origin.revision,
        sha256=origin.sha256,
    )


async def share_input(
    db: AsyncSession, user: User, task_id: int, revision: int, shared: bool, resource_ids: list[int]
) -> None:
    _, access = await tasks.load_task(db, task_id, user)
    require_owner(await lock_workspace(db, access))
    task = await tasks.lock_task(db, task_id)
    latest = await works.latest_work(db, task_id)
    if task.status != TaskStatus.DONE or not latest or latest.revision != revision:
        raise AppError(409, "stale_revision", "Select the accepted revision")
    work = await db.get(Work, task_id)
    if shared and not await public_method(db, task):
        raise AppError(409, "private_workspace", "Only public workspaces can share inputs")
    if resource_ids:
        allowed = {
            r.id for r in await resources.attached(db, task_id) if r.kind in ("skill", "context")
        }
        if not shared or not set(resource_ids) <= allowed:
            raise AppError(422, "invalid_resources", "Choose attached skills and context only")
    await db.execute(
        update(TaskResource)
        .where(TaskResource.task_id == task_id)
        .values(shared=TaskResource.resource_id.in_(resource_ids))
    )
    work.input_shared = shared
    await db.commit()


async def fork(
    db: AsyncSession, settings: Settings, source_id: int, user: User, name: str, install_text: bool
) -> Workspace:
    """The new workspace and its one file commit together. Never inherit member access."""
    public = await lock_workspace(db, await load_access(db, source_id, None), active=False)
    parent = public.workspace
    if parent.visibility != WorkspaceVisibility.PUBLIC:
        raise workspace_not_found(source_id)
    child = Workspace(
        name=name,
        description=parent.description,
        forked_from_id=parent.id,
        owner_id=user.id,
        created_by=user.id,
    )
    db.add(child)
    await db.flush()

    async def content():
        # Stream one accepted result at a time under the normal workspace upload limit.
        yield b'{"name":' + json.dumps(parent.name).encode() + b',"works":['
        installed: set[str] = set()
        offset = 0
        while page := await works.list_works(db, public, 50, offset):
            for task, revision in page:
                view = await works.work_content(db, task, revision)
                method = await describe(db, f"work:{task.id}", view, task.title)
                if install_text:
                    for item in method.shared_text:
                        if item.name not in installed:
                            await resources.insert_resource(
                                db, child.id, item.name, item.kind, item.content
                            )
                            installed.add(item.name)
                if offset:
                    yield b","
                yield work_type.dump_json(
                    SavedWork(method, revision.summary, view.text, citations(view))
                )
                offset += 1
        yield b'],"article":null}'

    return await _save_copy(db, settings, child, user, content())


def citations(view: works.WorkView) -> list[Citation]:
    return [
        Citation(
            item.source.title,
            item.source.location,
            item.source.kind,
            item.source.accessed_at,
            [Evidence(q.claim, q.quote, q.placement) for q in item.quotes],
        )
        for item in view.sources
    ]


async def fork_article(
    db: AsyncSession, settings: Settings, article_id: int, user: User, name: str
) -> Workspace:
    """This path never reads a pipeline, prompt, resource, model or workspace description."""
    article = await db.get(
        Publication, article_id, with_for_update={"read": True, "key_share": True}
    )
    if article is None:
        raise AppError(404, "publication_not_found", "Publication not found")
    work = await works.latest_work(db, article.work_id)
    if not work:
        raise AppError(404, "work_not_found", "Work not found")
    publisher = await db.get(Publisher, article.publisher_id)
    view = await works.work_content(db, await db.get(Task, article.work_id), work)
    saved = SavedArticle(
        article.id,
        article.title,
        publisher.name,
        article.published_at,
        article.description,
        view.text,
        citations(view),
        digest(view),
    )
    child = Workspace(name=name, owner_id=user.id, created_by=user.id)
    db.add(child)
    await db.flush()
    db.add(PublicationFork(workspace_id=child.id, publication_id=article.id))

    async def content():
        yield snapshot_type.dump_json(Snapshot(article.title, [], saved))

    return await _save_copy(db, settings, child, user, content())


async def follow_up(
    db: AsyncSession, settings: Settings, access: WorkspaceAccess, article_id: int
) -> TaskOrigin:
    saved = await snapshot(db, settings, access)
    if not saved or not saved.article or saved.article.id != article_id:
        raise AppError(409, "source_changed", "Check the publication snapshot")
    live = await db.get(Publication, article_id, with_for_update={"read": True, "key_share": True})
    return TaskOrigin(
        publication_id=article_id if live else None, revision=None, sha256=saved.article.sha256
    )


async def _save_copy(
    db: AsyncSession, settings: Settings, child: Workspace, user: User, chunks: AsyncIterator[bytes]
) -> Workspace:
    try:
        await files.store_file(
            db,
            settings,
            workspace_id=child.id,
            chunks=chunks,
            original_name="research-snapshot.json",
            original_path=None,
            content_type="application/json",
            actor=user,
            fork_snapshot=True,
        )
    except BaseException:
        await db.rollback()
        raise
    return child


async def snapshot(
    db: AsyncSession, settings: Settings, access: WorkspaceAccess
) -> Snapshot | None:
    require_inside(access)
    row = await db.scalar(
        select(WorkspaceFile).where(
            WorkspaceFile.workspace_id == access.workspace.id, WorkspaceFile.fork_snapshot
        )
    )
    if row is None:
        return None
    try:
        data = await asyncio.to_thread(files.file_path(settings, row).read_bytes)
        if hashlib.sha256(data).hexdigest() == row.sha256:
            return snapshot_type.validate_json(data)
    except (OSError, ValidationError):
        pass
    raise AppError(409, "work_unavailable", "Snapshot is missing or damaged")
