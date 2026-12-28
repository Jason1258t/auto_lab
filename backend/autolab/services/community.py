"""Public package identity, immutable versions and per-account stars."""

from sqlalchemy import delete, func, or_, select, tuple_
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from autolab.db.models import User
from autolab.db.models.tasks import CommunityPackage, CommunityRelease, LibraryItem, PackageStar
from autolab.errors import AppError


def missing() -> AppError:
    return AppError(404, "not_found", "Package or release not found")


async def check_source(db: AsyncSession, release_id: int) -> None:
    # Hold the reference until the new independent copy commits.
    if (
        await db.scalar(
            select(CommunityRelease.id)
            .where(CommunityRelease.id == release_id)
            .with_for_update(read=True)
        )
        is None
    ):
        raise missing()


async def publish(db: AsyncSession, user_id: int, item_id: int) -> int:
    item = await db.scalar(
        select(LibraryItem).where(LibraryItem.id == item_id, LibraryItem.owner_id == user_id)
    )
    if not item:
        raise missing()
    if item.source_release_id is not None:
        await check_source(db, item.source_release_id)
    key = dict(author_id=user_id, kind=item.kind, name=item.name)
    await db.execute(
        insert(CommunityPackage).values(**key, title=item.name).on_conflict_do_nothing()
    )
    package_id = await db.scalar(select(CommunityPackage.id).filter_by(**key).with_for_update())
    release_id = await db.scalar(
        insert(CommunityRelease)
        .values(
            package_id=package_id,
            version=item.version,
            content=item.content,
            source_release_id=item.source_release_id,
        )
        .on_conflict_do_nothing()
        .returning(CommunityRelease.id)
    )
    if release_id is None:
        raise AppError(409, "resource_exists", "Already published")
    return release_id


async def browse(
    db: AsyncSession,
    user_id: int,
    *,
    q: str = "",
    kind: str | None = None,
    author: str = "",
    starred: bool = False,
    popular: bool = False,
    before: int | None = None,
    release_id: int | None = None,
) -> list[dict]:
    # Aggregate independently. Joining all versions to all stars multiplies votes.
    p, r, s = CommunityPackage, CommunityRelease, PackageStar
    totals = (
        select(
            s.package_id, func.count().label("n"), func.bool_or(s.user_id == user_id).label("mine")
        )
        .group_by(s.package_id)
        .subquery()
    )
    count = func.coalesce(totals.c.n, 0)
    mine = func.coalesce(totals.c.mine, False)
    stmt = (
        select(
            r.id,
            r.package_id,
            p.kind,
            p.name,
            p.title,
            p.description,
            r.version,
            r.content,
            r.source_release_id,
            User.username.label("author"),
            User.display_name.label("author_display_name"),
            (p.author_id == user_id).label("mine"),
            count.label("star_count"),
            mine.label("starred"),
        )
        .select_from(p)
        .join(User, User.id == p.author_id)
        .join(r, r.package_id == p.id)
        .outerjoin(totals, totals.c.package_id == p.id)
    )
    if release_id is not None:
        stmt = stmt.where(r.id == release_id)
    else:
        latest = (
            select(r.package_id, func.max(r.version).label("version"))
            .group_by(r.package_id)
            .subquery()
        )
        stmt = stmt.join(latest, (latest.c.package_id == p.id) & (r.version == latest.c.version))
    if kind:
        stmt = stmt.where(p.kind == kind)
    if term := q.strip():
        stmt = stmt.where(
            or_(
                p.name.icontains(term, autoescape=True),
                p.title.icontains(term, autoescape=True),
                p.description.icontains(term, autoescape=True),
            )
        )
    term = author.strip().lstrip("@").strip()
    if term:
        stmt = stmt.where(
            or_(
                User.username.icontains(term, autoescape=True),
                User.display_name.icontains(term, autoescape=True),
            )
        )
    if starred:
        stmt = stmt.where(mine)
    if popular:
        if before is not None:
            cursor_count = (
                select(func.count())
                .select_from(PackageStar)
                .where(
                    PackageStar.package_id
                    == select(CommunityRelease.package_id)
                    .where(CommunityRelease.id == before)
                    .correlate(None)
                    .scalar_subquery()
                )
                .correlate(None)
                .scalar_subquery()
            )
            stmt = stmt.where(tuple_(count, r.id) < tuple_(cursor_count, before))
        stmt = stmt.order_by(count.desc())
    elif before is not None:
        stmt = stmt.where(r.id < before)
    return [
        dict(row) for row in (await db.execute(stmt.order_by(r.id.desc()).limit(30))).mappings()
    ]


async def change_star(db: AsyncSession, package_id: int, user_id: int, add: bool) -> None:
    if add:
        visible = await db.scalar(
            select(CommunityRelease.id)
            .where(CommunityRelease.package_id == package_id)
            .limit(1)
            .with_for_update(read=True)
        )
        if visible is None:
            raise missing()
        await db.execute(
            insert(PackageStar)
            .values(package_id=package_id, user_id=user_id)
            .on_conflict_do_nothing()
        )
    else:
        await db.execute(
            delete(PackageStar).where(
                PackageStar.package_id == package_id, PackageStar.user_id == user_id
            )
        )
    await db.commit()
