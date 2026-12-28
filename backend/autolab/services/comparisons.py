"""Read-only comparison of visible results. No model or log store calls."""

import asyncio
from collections import Counter
from dataclasses import dataclass
from decimal import Decimal
from difflib import SequenceMatcher

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from autolab.config import Settings
from autolab.db.models import (
    AccountGateway,
    LlmCall,
    LlmResponse,
    Model,
    ModelProvider,
    Publication,
    PublicationRating,
    Publisher,
    Task,
    TaskOrigin,
    User,
)
from autolab.db.models.enums import TaskStatus
from autolab.errors import AppError
from autolab.services import research, works
from autolab.services.permissions import load_access


@dataclass(frozen=True)
class Usage:
    input_tokens: int | None
    output_tokens: int | None
    estimated_cost: str | None


@dataclass(frozen=True)
class Metrics:
    ref: str
    title: str
    claims: int
    quotes: int
    sources: int
    unsourced: int
    rating: float | None
    votes: int
    publisher: str | None
    usage: Usage | None


@dataclass(frozen=True)
class EvidenceLink:
    claim: str
    quote: str
    location: str
    placement: str | None


@dataclass(frozen=True)
class Change:
    before: str
    after: str
    left_line: int
    right_line: int


@dataclass(frozen=True)
class Comparison:
    left: Metrics
    right: Metrics
    same_result: bool
    changes: list[Change]
    added_claims: list[str]
    removed_claims: list[str]
    added_sources: list[str]
    removed_sources: list[str]
    added: list[EvidenceLink]
    removed: list[EvidenceLink]
    retained: int


@dataclass(frozen=True)
class _Result:
    task_id: int | None
    metrics: Metrics
    text: str
    digest: str
    locations: set[str]
    evidence: Counter[EvidenceLink]


async def usage(db: AsyncSession, task_id: int) -> Usage | None:
    """All attempts, including revisions. Missing data must not lower the estimate."""
    query = (
        select(
            LlmResponse.input_tokens,
            LlmResponse.output_tokens,
            Model.cost_per_1m_input,
            Model.cost_per_1m_output,
            ModelProvider.adapter,
            AccountGateway.provider_id,
        )
        .select_from(LlmCall)
        .join(Model, LlmCall.model_id == Model.id)
        .join(ModelProvider, ModelProvider.id == Model.provider_id)
        .outerjoin(AccountGateway, AccountGateway.provider_id == Model.provider_id)
        .outerjoin(LlmResponse, LlmResponse.call_id == LlmCall.id)
        .where(LlmCall.task_id == task_id)
    )
    rows = (await db.execute(query)).all()
    if not rows or any(row.provider_id is not None for row in rows):
        return None
    cost = Decimal(0)
    known = True
    for incoming, outgoing, rate_in, rate_out, adapter, _ in rows:
        for count, rate in ((incoming, rate_in), (outgoing, rate_out)):
            if count is None or (rate is None and adapter != "ollama"):
                known = False
            elif rate is not None:
                cost += count * rate
    return Usage(
        None if any(r.input_tokens is None for r in rows) else sum(r.input_tokens for r in rows),
        None if any(r.output_tokens is None for r in rows) else sum(r.output_tokens for r in rows),
        format((cost / 1_000_000).normalize(), "f") if known else None,
    )


def _result(
    ref: str,
    title: str,
    text: str,
    citations: list[research.Citation],
    digest: str,
    task_id: int | None = None,
    totals: Usage | None = None,
    rating: float | None = None,
    votes: int = 0,
    publisher: str | None = None,
) -> _Result:
    evidence = Counter(
        EvidenceLink(q.claim, q.quote, item.location, q.placement)
        for item in citations
        for q in item.quotes
    )
    locations = {item.location for item in citations}
    metrics = Metrics(
        ref,
        title,
        len({q.claim for q in evidence}),
        evidence.total(),
        len(locations),
        text.count("⚠ no source"),
        rating=rating,
        votes=votes,
        usage=totals,
        publisher=publisher,
    )
    return _Result(task_id, metrics, text, digest, locations, evidence)


async def _saved(
    db: AsyncSession, settings: Settings, ref: str, task: Task, user: User | None
) -> _Result:
    """A snapshot reference is scoped to the derived task and verified against its origin."""
    access = await load_access(db, task.workspace_id, user)
    if access.can_see_inside:
        origin = await db.get(TaskOrigin, task.id)
        snapshot = await research.snapshot(db, settings, access) if origin else None
        if snapshot and origin:
            article = snapshot.article
            if article and article.sha256 == origin.sha256:
                return _result(ref, article.title, article.text, article.sources, article.sha256)
            for work in snapshot.works:
                if (
                    work.method.origin.sha256 == origin.sha256
                    and work.method.origin.revision == origin.revision
                ):
                    return _result(ref, work.method.title, work.text, work.sources, origin.sha256)
    raise AppError(404, "snapshot_missing", "No matching snapshot in this workspace")


async def _read(db: AsyncSession, settings: Settings, ref: str, user: User | None) -> _Result:
    kind, raw = ref.split(":")
    key = int(raw)
    if kind == "publication":
        article = await db.get(Publication, key)
        if not article:
            raise AppError(404, "publication_not_found", "Publication not found")
        task = await db.get(Task, article.work_id)
    else:
        task = await db.get(Task, key)
    if not task or task.status != TaskStatus.DONE:
        raise works.work_not_found(key)
    if kind == "snapshot":
        return await _saved(db, settings, ref, task, user)
    if kind == "work":
        view = await works.get_work(db, task.id, user)
        article = await db.scalar(select(Publication).where(Publication.work_id == task.id))
        title = task.title
        show_usage = True
    else:
        revision = await works.latest_work(db, task.id)
        if not revision:
            raise works.work_not_found(key)
        view = await works.work_content(db, task, revision)
        title = article.title
        show_usage = await research.public_method(db, task)
    rating, votes, publisher = None, 0, None
    if article:
        publisher = await db.scalar(
            select(Publisher.name).where(Publisher.id == article.publisher_id)
        )
        value, votes = (
            await db.execute(
                select(func.avg(PublicationRating.score), func.count()).where(
                    PublicationRating.publication_id == article.id
                )
            )
        ).one()
        rating = round(float(value), 2) if value is not None else None
    return _result(
        ref,
        title,
        view.text,
        research.citations(view),
        research.digest(view),
        task.id,
        await usage(db, task.id) if show_usage else None,
        rating,
        votes,
        publisher,
    )


def changes(before: str, after: str) -> list[Change]:
    if before == after:
        return []
    a, b = before.splitlines(keepends=True), after.splitlines(keepends=True)
    # Bound the worst case on repetitive generated text.
    if len(a) * len(b) > 4_000_000:
        return [Change(before, after, 1, 1)]
    return [
        Change("".join(a[i:j]), "".join(b[k:m]), i + 1, k + 1)
        for tag, i, j, k, m in SequenceMatcher(None, a, b, autojunk=False).get_opcodes()
        if tag != "equal"
    ]


async def compare(
    db: AsyncSession, settings: Settings, left: str, right: str, user: User | None
) -> Comparison:
    a = await _read(db, settings, left, user)
    b = await _read(db, settings, right, user)
    if a.task_id == b.task_id:
        raise AppError(422, "same_result", "Choose two different works")
    claims_a, claims_b = {q.claim for q in a.evidence}, {q.claim for q in b.evidence}
    return Comparison(
        a.metrics,
        b.metrics,
        a.digest == b.digest,
        await asyncio.to_thread(changes, a.text, b.text),
        sorted(claims_b - claims_a),
        sorted(claims_a - claims_b),
        sorted(b.locations - a.locations),
        sorted(a.locations - b.locations),
        list((b.evidence - a.evidence).elements()),
        list((a.evidence - b.evidence).elements()),
        (a.evidence & b.evidence).total(),
    )
