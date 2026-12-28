"""Private library and explicit, independent community copies."""

import re
from typing import Literal

from fastapi import APIRouter, Query
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import delete, select, update
from sqlalchemy.dialects.postgresql import insert

from autolab.api.deps import CurrentPrincipal, DbSession
from autolab.db.models.tasks import CommunityPackage, CommunityRelease, LibraryItem
from autolab.errors import AppError
from autolab.services import community
from autolab_engine.pipelines import PipelineError, parse_pipeline

router = APIRouter(tags=["library"])


Kind = Literal["skill", "context", "pipeline", "mcp_search", "mcp_context", "agent"]


class ItemIn(BaseModel):
    source_release_id: int | None = Field(default=None, gt=0, le=2**63 - 1)
    name: str = Field(min_length=1, max_length=100)
    version: int = Field(ge=1, le=2147483647)
    kind: Kind
    content: str = Field(min_length=1, max_length=100000)


class ItemOut(ItemIn):
    model_config = ConfigDict(from_attributes=True)
    id: int


class ReleaseOut(ItemOut):
    package_id: int
    title: str
    description: str
    author: str
    author_display_name: str
    mine: bool
    star_count: int
    starred: bool


class PackageEdit(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    title: str = Field(min_length=1, max_length=100)
    description: str = Field(max_length=1000)


@router.get("/library")
async def mine(
    principal: CurrentPrincipal,
    db: DbSession,
    before: int | None = None,
    q: str = Query("", max_length=200),
    kind: Kind | None = None,
) -> list[ItemOut]:
    stmt = select(LibraryItem).where(LibraryItem.owner_id == principal.user.id)
    if term := q.strip():
        stmt = stmt.where(LibraryItem.name.icontains(term, autoescape=True))
    if kind:
        stmt = stmt.where(LibraryItem.kind == kind)
    if before is not None:
        stmt = stmt.where(LibraryItem.id < before)
    return [
        ItemOut.model_validate(r)
        for r in await db.scalars(stmt.order_by(LibraryItem.id.desc()).limit(30))
    ]


@router.post("/library", status_code=201)
async def save(body: ItemIn, principal: CurrentPrincipal, db: DbSession) -> ItemOut:
    body.name = body.name.strip()
    if (
        not body.name
        or not body.content.strip()
        or (body.kind != "pipeline" and len(body.content) > 8000)
    ):
        raise AppError(422, "validation_error", "Check the name and content length")
    if body.kind == "pipeline":
        try:
            parse_pipeline(body.content, "library")
        except (PipelineError, RecursionError, ValueError) as exc:
            raise AppError(422, "invalid_pipeline", "Invalid pipeline YAML") from exc
    if body.kind.startswith("mcp_") and not re.fullmatch(r"[a-z][a-z0-9_.-]{0,62}", body.content):
        raise AppError(422, "validation_error", "Use a public tool name only")
    if body.source_release_id is not None:
        await community.check_source(db, body.source_release_id)
    row = await db.scalar(
        insert(LibraryItem)
        .values(owner_id=principal.user.id, **body.model_dump())
        .on_conflict_do_nothing()
        .returning(LibraryItem)
    )
    if not row:
        raise AppError(409, "resource_exists", "This version already exists")
    await db.commit()
    return ItemOut.model_validate(row)


@router.post("/library/{item_id}/publish", status_code=201)
async def publish(item_id: int, principal: CurrentPrincipal, db: DbSession) -> ReleaseOut:
    release_id = await community.publish(db, principal.user.id, item_id)
    rows = await community.browse(db, principal.user.id, release_id=release_id)
    await db.commit()
    return ReleaseOut(**rows[0])


@router.get("/community")
async def browse(
    principal: CurrentPrincipal,
    db: DbSession,
    before: int | None = None,
    q: str = Query("", max_length=200),
    kind: Kind | None = None,
    author: str = Query("", max_length=100),
    starred: bool = False,
    sort: Literal["recent", "stars"] = "recent",
) -> list[ReleaseOut]:
    rows = await community.browse(
        db,
        principal.user.id,
        q=q,
        kind=kind,
        author=author,
        starred=starred,
        popular=sort == "stars",
        before=before,
    )
    return [ReleaseOut(**row) for row in rows]


@router.get("/community/{release_id}")
async def get_release(release_id: int, principal: CurrentPrincipal, db: DbSession) -> ReleaseOut:
    rows = await community.browse(db, principal.user.id, release_id=release_id)
    if not rows:
        raise community.missing()
    return ReleaseOut(**rows[0])


@router.patch("/community/packages/{package_id}", status_code=204)
async def edit_package(
    package_id: int, body: PackageEdit, principal: CurrentPrincipal, db: DbSession
) -> None:
    result = await db.execute(
        update(CommunityPackage)
        .where(CommunityPackage.id == package_id, CommunityPackage.author_id == principal.user.id)
        .values(**body.model_dump())
    )
    if not result.rowcount:
        raise community.missing()
    await db.commit()


@router.put("/community/packages/{package_id}/star", status_code=204)
async def star(package_id: int, principal: CurrentPrincipal, db: DbSession) -> None:
    await community.change_star(db, package_id, principal.user.id, True)


@router.delete("/community/packages/{package_id}/star", status_code=204)
async def unstar(package_id: int, principal: CurrentPrincipal, db: DbSession) -> None:
    await community.change_star(db, package_id, principal.user.id, False)


@router.delete("/community/{release_id}", status_code=204)
async def withdraw(release_id: int, principal: CurrentPrincipal, db: DbSession) -> None:
    owned = select(CommunityPackage.id).where(CommunityPackage.author_id == principal.user.id)
    result = await db.execute(
        delete(CommunityRelease).where(
            CommunityRelease.id == release_id, CommunityRelease.package_id.in_(owned)
        )
    )
    if not result.rowcount:
        raise community.missing()
    await db.commit()
