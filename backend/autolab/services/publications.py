"""Publishers and publications (results_and_evidence.md).

A publisher is a public signature; a publication shows a work under it,
without showing the workspace. Rules (backend_spec.md, section 6): only
the workspace owner publishes, only an accepted (done) task, only under
a publisher they own. A work is published once (publications.work_id is
unique). Publications are public.
"""

from sqlalchemy import delete, desc, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from autolab.db.models import (
    Publication,
    PublicationRating,
    Publisher,
    Quote,
    Task,
    User,
    Work,
    WorkRevision,
    WorkSource,
)
from autolab.db.models.enums import TaskStatus
from autolab.errors import AppError
from autolab.services import activity
from autolab.services.permissions import forbidden, load_access, lock_workspace
from autolab.services.tasks import lock_task
from autolab.services.works import latest_work, read_work, work_not_found


def publisher_not_found(publisher_id: int) -> AppError:
    return AppError(404, "publisher_not_found", f"Publisher {publisher_id} not found")


def publication_not_found(publication_id: int) -> AppError:
    return AppError(404, "publication_not_found", f"Publication {publication_id} not found")


async def create_publisher(
    db: AsyncSession, user: User, *, name: str, description: str | None
) -> Publisher:
    publisher = Publisher(name=name, description=description, owner_id=user.id)
    db.add(publisher)
    try:
        await db.flush()
    except IntegrityError as exc:
        await db.rollback()
        raise AppError(409, "publisher_exists", f"The name {name!r} is taken") from exc
    activity.record(
        db,
        "publisher_created",
        actor=user,
        target_type="publisher",
        target_id=publisher.id,
        target_label=name,
    )
    await db.commit()
    return publisher


async def my_publishers(db: AsyncSession, user: User) -> list[Publisher]:
    query = select(Publisher).where(Publisher.owner_id == user.id).order_by(Publisher.name)
    return list(await db.scalars(query))


async def get_publisher(db: AsyncSession, publisher_id: int) -> Publisher:
    publisher = await db.get(Publisher, publisher_id)
    if publisher is None:
        raise publisher_not_found(publisher_id)
    return publisher


async def publish(
    db: AsyncSession,
    user: User,
    *,
    task_id: int,
    publisher_id: int,
    title: str,
    description: str | None,
) -> Publication:
    task = await db.get(Task, task_id)
    work = await db.get(Work, task_id)
    if task is None or work is None:
        raise AppError(404, "work_not_found", f"Task {task_id} has no work")
    access = await load_access(db, task.workspace_id, user)  # 404 for outsiders
    access = await lock_workspace(db, access)
    task = await lock_task(db, task_id)
    if not access.is_owner:
        raise forbidden("Only the owner of the workspace can publish its works")
    if task.status != TaskStatus.DONE:
        raise AppError(409, "task_not_accepted", "Only an accepted work can be published")
    current = await latest_work(db, task_id)
    if not current:
        raise work_not_found(task_id)
    await read_work(current)
    publisher = await get_publisher(db, publisher_id)
    if publisher.owner_id != user.id:
        raise forbidden("You can publish only under your own publisher")

    publication = Publication(
        work_id=task_id, publisher_id=publisher_id, title=title, description=description
    )
    db.add(publication)
    try:
        await db.flush()
    except IntegrityError as exc:
        await db.rollback()
        raise AppError(409, "already_published", "This work is already published") from exc
    activity.record(
        db,
        "work_published",
        actor=user,
        workspace_id=task.workspace_id,
        target_type="publication",
        target_id=publication.id,
        target_label=title,
        details={"publisher": publisher.name},
    )
    await db.commit()
    await db.refresh(publication)
    return publication


def publication_query(q: str = "", evidence: bool = False):
    # Ratings and quotes have different cardinalities. Count them separately.
    ratings = (
        select(
            PublicationRating.publication_id,
            func.count().label("votes"),
            func.avg(PublicationRating.score).label("average"),
        )
        .group_by(PublicationRating.publication_id)
        .subquery()
    )
    latest = (
        select(func.max(WorkRevision.revision))
        .where(WorkRevision.task_id == WorkSource.work_id)
        .correlate(WorkSource)
        .scalar_subquery()
    )
    term = q.strip()
    fields = [WorkSource.work_id, func.count().label("quotes")]
    if term:
        fields.append(
            func.bool_or(
                WorkSource.title.icontains(term, autoescape=True)
                | Quote.claim.icontains(term, autoescape=True)
                | Quote.quote.icontains(term, autoescape=True)
            ).label("matches")
        )
    sources = (
        select(*fields)
        .select_from(WorkSource)
        .join(Publication, Publication.work_id == WorkSource.work_id)
        .join(Quote, Quote.work_source_id == WorkSource.id)
        .where(WorkSource.revision == latest)
        .group_by(WorkSource.work_id)
        .subquery()
    )
    query = (
        select(
            Publication,
            Publisher,
            func.coalesce(ratings.c.votes, 0).label("rating_count"),
            ratings.c.average.label("rating_average"),
            func.coalesce(sources.c.quotes, 0).label("quote_count"),
        )
        .join(Publisher, Publisher.id == Publication.publisher_id)
        .outerjoin(ratings, ratings.c.publication_id == Publication.id)
        .outerjoin(sources, sources.c.work_id == Publication.work_id)
    )
    if evidence:
        query = query.where(sources.c.quotes > 0)
    if term:
        query = query.where(
            Publication.title.icontains(term, autoescape=True)
            | Publication.description.icontains(term, autoescape=True)
            | Publisher.name.icontains(term, autoescape=True)
            | sources.c.matches
        )
    return query


async def list_publications(
    db: AsyncSession,
    publisher_id: int | None,
    limit: int,
    offset: int,
    *,
    q: str,
    evidence: bool,
    sort: str,
):
    query = publication_query(q, evidence)
    if publisher_id is not None:
        query = query.where(Publication.publisher_id == publisher_id)
    if sort == "rating":
        query = query.order_by(desc("rating_average").nulls_last(), desc("rating_count"))
    query = query.order_by(Publication.published_at.desc(), Publication.id.desc())
    return (await db.execute(query.limit(limit).offset(offset))).all()


async def get_publication(db: AsyncSession, publication_id: int):
    row = (await db.execute(publication_query().where(Publication.id == publication_id))).first()
    if row is None:
        raise publication_not_found(publication_id)
    return row


async def rate(db: AsyncSession, publication_id: int, user: User, score: int | None) -> None:
    row = (
        await db.execute(
            select(Publication.id, Publisher.owner_id)
            .join(Publisher, Publisher.id == Publication.publisher_id)
            .where(Publication.id == publication_id)
            .with_for_update(read=True, of=Publication)
        )
    ).first()
    if row is None:
        raise publication_not_found(publication_id)
    if score is None:
        await db.execute(
            delete(PublicationRating).filter_by(publication_id=publication_id, user_id=user.id)
        )
    else:
        if row.owner_id == user.id:
            raise forbidden("You cannot rate your own publication")
        await db.execute(
            insert(PublicationRating)
            .values(publication_id=publication_id, user_id=user.id, score=score)
            .on_conflict_do_update(
                index_elements=["publication_id", "user_id"], set_={"score": score}
            )
        )
    await db.commit()


async def delete_publication(db: AsyncSession, publication_id: int) -> None:
    """Admins only (there is no 'withdraw' yet, see BACKLOG.md). After
    this, the task can be deleted again (publications.work_id is RESTRICT)."""
    publication = await db.get(Publication, publication_id)
    if publication is None:
        raise publication_not_found(publication_id)
    await db.delete(publication)
    await db.commit()
