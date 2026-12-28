"""Reading results: the work (text, sources, quotes) and the LLM calls.

Who sees a work: members always; in a public workspace anyone, but only
works of accepted (done) tasks. LLM calls and logs: members only.
"""

import asyncio
from dataclasses import dataclass
from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from autolab.db.models import LlmCall, LlmResponse, Quote, Task, User, WorkRevision, WorkSource
from autolab.db.models.enums import TaskStatus
from autolab.errors import AppError
from autolab.logstore import LogStore
from autolab.services.permissions import WorkspaceAccess, load_access, require_inside
from autolab.services.tasks import load_task


@dataclass(frozen=True)
class SourceView:
    source: WorkSource
    quotes: list[Quote]


@dataclass(frozen=True)
class WorkView:
    task: Task
    work: WorkRevision
    text: str
    sources: list[SourceView]


def work_not_found(task_id: int) -> AppError:
    return AppError(404, "work_not_found", f"Task {task_id} has no work to show")


def _public_ok(access: WorkspaceAccess, task: Task) -> bool:
    return access.can_see_inside or task.status == TaskStatus.DONE


async def latest_work(db: AsyncSession, task_id: int) -> WorkRevision | None:
    return await db.scalar(
        select(WorkRevision)
        .where(WorkRevision.task_id == task_id)
        .order_by(WorkRevision.revision.desc())
        .limit(1)
    )


async def read_work(work: WorkRevision) -> str:
    try:
        text = await asyncio.to_thread(Path(work.file_path).read_text, encoding="utf-8")
        if text.strip():
            return text
    except (OSError, UnicodeError):
        pass
    raise AppError(
        409, "work_unavailable", "The result file is unavailable. Contact the administrator."
    )


async def get_work(
    db: AsyncSession, task_id: int, user: User | None, revision: int | None = None
) -> WorkView:
    task = await db.get(Task, task_id)
    if task is None:
        raise work_not_found(task_id)
    try:
        access = await load_access(db, task.workspace_id, user)
    except AppError:
        raise work_not_found(task_id) from None
    work = await latest_work(db, task_id)
    if revision is not None and work and work.revision != revision:
        work = await db.get(WorkRevision, (task_id, revision)) if access.can_see_inside else None
    if work is None or not _public_ok(access, task):
        raise work_not_found(task_id)

    return await work_content(db, task, work)


async def work_content(db: AsyncSession, task: Task, work: WorkRevision) -> WorkView:
    """Text, sources and quotes of a work, without an access check (the
    caller checks; publications are public)."""
    sources = list(
        await db.scalars(
            select(WorkSource)
            .where(WorkSource.work_id == task.id, WorkSource.revision == work.revision)
            .order_by(WorkSource.id)
        )
    )
    quotes = list(
        await db.scalars(
            select(Quote)
            .where(Quote.work_source_id.in_([s.id for s in sources]))
            .order_by(Quote.id)
        )
    )
    text = await read_work(work)
    return WorkView(
        task=task,
        work=work,
        text=text,
        sources=[SourceView(s, [q for q in quotes if q.work_source_id == s.id]) for s in sources],
    )


async def list_works(
    db: AsyncSession, access: WorkspaceAccess, limit: int, offset: int, q: str = ""
) -> list[tuple[Task, WorkRevision]]:
    """Works of a workspace, newest first. Outsiders of a public workspace
    see only accepted ones."""
    query = (
        select(Task, WorkRevision)
        .join(WorkRevision, WorkRevision.task_id == Task.id)
        .where(
            WorkRevision.revision
            == select(func.max(WorkRevision.revision))
            .where(WorkRevision.task_id == Task.id)
            .correlate(Task)
            .scalar_subquery()
        )
        .where(Task.workspace_id == access.workspace.id)
        .order_by(WorkRevision.updated_at.desc(), Task.id.desc())
        .limit(limit)
        .offset(offset)
    )
    if term := q.strip():
        query = query.where(
            Task.title.icontains(term, autoescape=True)
            | WorkRevision.summary.icontains(term, autoescape=True)
        )
    if not access.can_see_inside:
        query = query.where(Task.status == TaskStatus.DONE)
    return [(task, work) for task, work in await db.execute(query)]


async def list_calls(
    db: AsyncSession, task_id: int, user: User
) -> list[tuple[LlmCall, LlmResponse | None]]:
    view, access = await load_task(db, task_id, user)
    require_inside(access)
    rows = await db.execute(
        select(LlmCall, LlmResponse)
        .outerjoin(LlmResponse, LlmResponse.call_id == LlmCall.id)
        .where(LlmCall.task_id == task_id)
        .order_by(LlmCall.id)
    )
    return [(call, response) for call, response in rows]


async def get_call_log(db: AsyncSession, log_store: LogStore, call_id: int, user: User) -> dict:
    """The full prompt and answer of one call, from the log store."""
    call = await db.get(LlmCall, call_id)
    if call is None:
        raise AppError(404, "call_not_found", f"Call {call_id} not found")
    try:
        await load_task(db, call.task_id, user)
    except AppError:
        raise AppError(404, "call_not_found", f"Call {call_id} not found") from None
    log = await log_store.get(call_id)
    if log is None:
        raise AppError(404, "log_not_found", f"No log for call {call_id}")
    return log
