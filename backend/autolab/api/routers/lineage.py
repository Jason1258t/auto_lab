"""Compare readable research and browse its visible family."""

from typing import Annotated

from fastapi import APIRouter, Query, Response
from pydantic import Field

from autolab.api.deps import DbSession, OptionalUser, SettingsDep
from autolab.services import comparisons, lineage

router = APIRouter(tags=["research"])
Comparable = Annotated[str, Query(pattern=r"^(work|publication|snapshot):[1-9][0-9]{0,17}$")]


@router.get("/comparisons")
async def compare(
    left: Comparable,
    right: Comparable,
    db: DbSession,
    settings: SettingsDep,
    user: OptionalUser,
    response: Response,
) -> comparisons.Comparison:
    response.headers["Cache-Control"] = "private, no-store"
    return await comparisons.compare(db, settings, left, right, user)


@router.get("/lineage/{source}")
async def family(
    source: Annotated[str, Field(pattern=r"^(work|publication|workspace):[1-9][0-9]{0,17}$")],
    db: DbSession,
    user: OptionalUser,
    response: Response,
) -> lineage.Tree:
    response.headers["Cache-Control"] = "private, no-store"
    return await lineage.lineage(db, source, user)
