"""Save the work of a finished task (pipeline_spec.md, end of 4).

The text itself is built by the engine (autolab_engine.work). Here: the
file under data/works is written before the revision, sources and quotes
become visible in one database transaction.
"""

from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from uuid import uuid4

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from autolab.config import Settings
from autolab.db.models import Quote, Task, Work, WorkRevision, WorkSource
from autolab.db.models.enums import SourceKind
from autolab_engine.pipelines import PipelineFile
from autolab_engine.work import build_work


async def assemble_work(
    db: AsyncSession,
    settings: Settings,
    task: Task,
    pipeline: PipelineFile,
    outputs: dict[str, dict[str, Any]],
) -> None:
    """Caller holds the task lock and commits the transition to review."""
    result = build_work(task.title, pipeline, outputs)
    now = datetime.now(UTC)
    latest = await db.scalar(
        select(func.max(WorkRevision.revision)).where(WorkRevision.task_id == task.id)
    )
    if latest is None:
        db.add(Work(task_id=task.id))
        await db.flush()
    revision = (latest or 0) + 1
    # A rollback or a lost commit reply must never overwrite a previous result.
    path = (
        Path(settings.data_dir)
        / "works"
        / "by-task"
        / str(task.id)
        / f"{revision}-{uuid4().hex}.md"
    )
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("x", encoding="utf-8") as file:
        file.write(result.markdown)
    db.add(
        WorkRevision(
            task_id=task.id, revision=revision, file_path=str(path), summary=result.summary
        )
    )
    await db.flush()

    sources: dict[str, WorkSource] = {}
    for fact in result.facts:
        url = fact["source"]["url"]
        if url not in sources:
            sources[url] = WorkSource(
                work_id=task.id,
                revision=revision,
                title=fact["source"]["title"] or url,
                kind=SourceKind.WEB,
                location=url,
                accessed_at=now,
            )
            db.add(sources[url])
    await db.flush()
    db.add_all(
        Quote(
            work_source_id=sources[fact["source"]["url"]].id,
            claim=fact["claim"],
            quote=fact["quote"],
            placement=fact["source"]["url"],
        )
        for fact in result.facts
    )
