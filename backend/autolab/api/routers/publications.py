"""Publishers and publications. Reading is public; the workspace is never
shown."""

from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Query, Response, status
from pydantic import BaseModel, ConfigDict, Field

from autolab.api.deps import AdminPrincipal, CurrentPrincipal, DbSession, OptionalUser, SettingsDep
from autolab.api.routers.results import QuoteOut, SourceOut
from autolab.api.routers.workspaces import ForkIn, one_out
from autolab.api.schemas.workspaces import WorkspaceOut
from autolab.db.models import PublicationRating, Task
from autolab.services import publications as publications_service
from autolab.services import research
from autolab.services.works import latest_work, work_content, work_not_found

router = APIRouter(tags=["publications"])
admin_router = APIRouter(prefix="/admin", tags=["admin"])


class PublisherIn(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=100)
    description: str | None = Field(default=None, max_length=2000)


class PublisherOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    description: str | None
    created_at: datetime


class PublicationIn(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    task_id: int  # the work = the task's result
    publisher_id: int
    title: str = Field(min_length=1, max_length=300)
    description: str | None = Field(default=None, max_length=5000)


class PublicationOut(BaseModel):
    id: int
    title: str
    description: str | None
    published_at: datetime
    publisher: PublisherOut
    rating_count: int
    rating_average: float | None
    quote_count: int


class RatingIn(BaseModel):
    score: int = Field(strict=True, ge=1, le=5)


class PublicationDetail(PublicationOut):
    method_available: bool
    my_rating: int | None
    can_rate: bool
    text: str  # markdown of the work
    sources: list[SourceOut]


def publication_out(
    publication, publisher, rating_count, rating_average, quote_count
) -> PublicationOut:
    return PublicationOut(
        id=publication.id,
        title=publication.title,
        description=publication.description,
        published_at=publication.published_at,
        publisher=PublisherOut.model_validate(publisher),
        rating_count=rating_count,
        rating_average=rating_average,
        quote_count=quote_count,
    )


@router.post("/publishers", status_code=status.HTTP_201_CREATED)
async def create_publisher(
    body: PublisherIn, principal: CurrentPrincipal, db: DbSession
) -> PublisherOut:
    publisher = await publications_service.create_publisher(
        db, principal.user, name=body.name, description=body.description
    )
    return PublisherOut.model_validate(publisher)


@router.get("/publishers/mine")
async def my_publishers(principal: CurrentPrincipal, db: DbSession) -> list[PublisherOut]:
    return [
        PublisherOut.model_validate(p)
        for p in await publications_service.my_publishers(db, principal.user)
    ]


@router.get("/publishers/{publisher_id}")
async def get_publisher(publisher_id: int, db: DbSession) -> PublisherOut:
    return PublisherOut.model_validate(await publications_service.get_publisher(db, publisher_id))


@router.post("/publications", status_code=status.HTTP_201_CREATED)
async def publish(
    body: PublicationIn, principal: CurrentPrincipal, db: DbSession
) -> PublicationOut:
    publication = await publications_service.publish(
        db,
        principal.user,
        task_id=body.task_id,
        publisher_id=body.publisher_id,
        title=body.title,
        description=body.description,
    )
    return publication_out(*await publications_service.get_publication(db, publication.id))


@router.get("/publications")
async def list_publications(
    db: DbSession,
    publisher_id: int | None = None,
    q: str = Query("", max_length=200),
    evidence: bool = False,
    sort: Literal["recent", "rating"] = "recent",
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[PublicationOut]:
    rows = await publications_service.list_publications(
        db, publisher_id, limit, offset, q=q, evidence=evidence, sort=sort
    )
    return [publication_out(*row) for row in rows]


@router.get("/publications/{publication_id}")
async def get_publication(
    publication_id: int, db: DbSession, user: OptionalUser, response: Response
) -> PublicationDetail:
    response.headers["Cache-Control"] = "private, no-store"
    row = await publications_service.get_publication(db, publication_id)
    publication, publisher = row[:2]
    rating = await db.get(PublicationRating, (publication_id, user.id)) if user else None
    work = await latest_work(db, publication.work_id)
    if work is None:
        raise work_not_found(publication.work_id)
    view = await work_content(db, await db.get(Task, publication.work_id), work)
    return PublicationDetail(
        **publication_out(*row).model_dump(),
        method_available=await research.public_method(db, view.task),
        my_rating=rating.score if rating else None,
        can_rate=user is not None and publisher.owner_id != user.id,
        text=view.text,
        sources=[
            SourceOut(
                id=s.source.id,
                title=s.source.title,
                kind=s.source.kind,
                location=s.source.location,
                accessed_at=s.source.accessed_at,
                quotes=[QuoteOut.model_validate(q) for q in s.quotes],
            )
            for s in view.sources
        ],
    )


@router.post("/publications/{publication_id}/fork", status_code=201)
async def fork_publication(
    publication_id: int,
    body: ForkIn,
    db: DbSession,
    principal: CurrentPrincipal,
    settings: SettingsDep,
) -> WorkspaceOut:
    child = await research.fork_article(db, settings, publication_id, principal.user, body.name)
    result = await one_out(db, child, principal.user, [])
    result.has_snapshot = True
    return result


@router.put("/publications/{publication_id}/rating", status_code=204)
async def rate(
    publication_id: int, body: RatingIn, principal: CurrentPrincipal, db: DbSession
) -> None:
    await publications_service.rate(db, publication_id, principal.user, body.score)


@router.delete("/publications/{publication_id}/rating", status_code=204)
async def remove_rating(publication_id: int, principal: CurrentPrincipal, db: DbSession) -> None:
    await publications_service.rate(db, publication_id, principal.user, None)


@admin_router.delete("/publications/{publication_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_publication(publication_id: int, _: AdminPrincipal, db: DbSession) -> None:
    await publications_service.delete_publication(db, publication_id)
