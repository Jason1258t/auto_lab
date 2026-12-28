"""Bounded family trees. Project permissions before counting or walking children."""

from dataclasses import dataclass
from datetime import datetime
from typing import Literal

from sqlalchemy import false, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from autolab.db.models import (
    Membership,
    Publication,
    PublicationFork,
    Publisher,
    Task,
    TaskOrigin,
    User,
    Workspace,
)
from autolab.db.models.enums import TaskStatus, WorkspaceVisibility
from autolab.errors import AppError
from autolab.services.admins import is_admin

MAX_DEPTH = 8
MAX_NODES = 80
Relation = Literal["fork", "article_fork", "reproduction", "follow_up"]
Key = tuple[str, int]


@dataclass(frozen=True)
class Branch:
    ref: str
    title: str
    parent: str | None
    relation: Relation | None
    date: datetime
    publisher: str | None
    archived: bool


@dataclass(frozen=True)
class Tree:
    focus: str
    nodes: list[Branch]
    truncated: bool


@dataclass(frozen=True)
class _Node:
    key: Key
    ref: str
    title: str
    parent: Key | None
    relation: Relation | None
    date: datetime
    publisher: str | None = None
    archived: bool = False


def _visible(user: User | None, admin: bool):
    if admin:
        return True
    public = Workspace.visibility == WorkspaceVisibility.PUBLIC
    if not user:
        return public
    member = select(Membership.workspace_id).where(Membership.user_id == user.id)
    return or_(public, Workspace.owner_id == user.id, Workspace.id.in_(member))


# Each task and its publication represent a single result. Use task keys internally
# so children from either path are siblings. Never return an internal key to the UI.
async def _results(db, visible, *, focus=None, parents=(), limit=1):
    original = aliased(Publication)
    query = (
        select(
            Task.id,
            Task.title,
            func.coalesce(Task.finished_at, Task.created_at).label("finished_at"),
            Publication.id.label("article"),
            Publication.title.label("headline"),
            Publication.published_at,
            Publisher.name,
            TaskOrigin.source_task_id,
            original.work_id,
            TaskOrigin.revision,
            Workspace.visibility,
        )
        .select_from(Task)
        .join(Workspace, Workspace.id == Task.workspace_id)
        .outerjoin(Publication, Publication.work_id == Task.id)
        .outerjoin(Publisher, Publisher.id == Publication.publisher_id)
        .outerjoin(TaskOrigin, TaskOrigin.task_id == Task.id)
        .outerjoin(original, original.id == TaskOrigin.publication_id)
        .where(Task.status == TaskStatus.DONE, or_(visible, Publication.id.is_not(None)))
    )
    if focus:
        kind, key = focus
        if kind == "publication":
            query = query.where(Publication.id == key)
        else:
            query = query.where(Task.id == key)
            if kind == "work":
                query = query.where(visible)
    else:
        query = query.where(
            or_(TaskOrigin.source_task_id.in_(parents), original.work_id.in_(parents))
        )
        # A closed article exposes explicit publication attribution only.
        query = query.where(or_(visible, original.work_id.is_not(None)))
    nodes = []
    for row in await db.execute(query.order_by(Task.id).limit(limit)):
        work_view = (focus and focus[0] == "work") or not row.article
        parent = row.source_task_id or row.work_id
        if not work_view and row.visibility == WorkspaceVisibility.PRIVATE and row.source_task_id:
            parent = None
        nodes.append(
            _Node(
                ("result", row.id),
                f"work:{row.id}" if work_view else f"publication:{row.article}",
                row.title if work_view else row.headline,
                ("result", parent) if parent else None,
                "reproduction" if row.revision else "follow_up",
                row.finished_at if work_view else row.published_at,
                None if work_view else row.name,
            )
        )
    return nodes


async def _spaces(db, visible, *, key=None, spaces=(), results=(), limit=1):
    query = (
        select(
            Workspace.id,
            Workspace.name,
            Workspace.forked_from_id,
            Workspace.created_at,
            Workspace.archived_at,
            Publication.work_id,
        )
        .outerjoin(PublicationFork, PublicationFork.workspace_id == Workspace.id)
        .outerjoin(Publication, Publication.id == PublicationFork.publication_id)
        .where(visible)
    )
    if key:
        query = query.where(Workspace.id == key)
    else:
        query = query.where(
            or_(
                Workspace.forked_from_id.in_(spaces) if spaces else false(),
                Publication.work_id.in_(results) if results else false(),
            )
        )
    nodes = []
    for row in await db.execute(query.order_by(Workspace.id).limit(limit)):
        parent = None
        if row.forked_from_id:
            parent = ("workspace", row.forked_from_id)
        elif row.work_id:
            parent = ("result", row.work_id)
        nodes.append(
            _Node(
                ("workspace", row.id),
                f"workspace:{row.id}",
                row.name,
                parent,
                "article_fork" if row.work_id else "fork",
                row.created_at,
                archived=row.archived_at is not None,
            )
        )
    return nodes


async def lineage(db: AsyncSession, ref: str, user: User | None) -> Tree:
    visible = _visible(user, await is_admin(db, user.id) if user else False)

    async def lookup(key: Key):
        if key[0] == "workspace":
            rows = await _spaces(db, visible, key=key[1])
        else:
            rows = await _results(db, visible, focus=key)
        return rows[0] if rows else None

    kind, raw = ref.split(":")
    focus = await lookup((kind, int(raw)))
    if not focus:
        raise AppError(404, "lineage_missing", "This result or workspace is unavailable")
    path = [focus]
    seen = {focus.key}
    truncated = False
    while parent := path[-1].parent:
        if parent in seen or len(path) > MAX_DEPTH:
            truncated = True
            break
        item = await lookup(parent)
        if not item:
            break
        seen.add(item.key)
        path.append(item)

    # Keep the entire visible path even if a large sibling group fills the page.
    found = {n.key: n for n in reversed(path)}
    frontier = list(found)
    for depth in range(MAX_DEPTH + 1):
        space_ids = [i for kind, i in frontier if kind == "workspace"]
        result_ids = [i for kind, i in frontier if kind == "result"]
        limit = MAX_NODES - len(found) + len(path) + 1
        children = await _spaces(db, visible, spaces=space_ids, results=result_ids, limit=limit)
        if result_ids:
            children.extend(await _results(db, visible, parents=result_ids, limit=limit))
        frontier = []
        for child in sorted(children, key=lambda item: item.date):
            if child.key in found or child.parent not in found:
                continue
            if len(found) == MAX_NODES or depth == MAX_DEPTH:
                truncated = True
                break
            found[child.key] = child
            frontier.append(child.key)
        if not frontier or len(found) == MAX_NODES:
            if frontier:
                truncated = True
            break

    nodes = []
    for node in found.values():
        parent = found.get(node.parent) if node.parent and node.key != path[-1].key else None
        nodes.append(
            Branch(
                node.ref,
                node.title,
                parent.ref if parent else None,
                node.relation if parent else None,
                node.date,
                node.publisher,
                node.archived,
            )
        )
    return Tree(focus.ref, nodes, truncated)
