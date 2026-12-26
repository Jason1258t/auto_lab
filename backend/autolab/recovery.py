"""Repair interrupted tasks while preserving active owners."""

from datetime import UTC, datetime

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from autolab.db.models import LlmCall, Task, TaskStep
from autolab.db.models.enums import LlmCallStatus, TaskStatus, TaskStepStatus


async def recover_tasks(db: AsyncSession) -> int:
    """Repair only abandoned tasks. Never fail another worker's calls."""
    candidates = await db.scalars(
        select(Task.id)
        .where(Task.status == TaskStatus.RUNNING)
        .order_by(Task.id)
        .with_for_update(skip_locked=True)
    )
    abandoned = [
        task_id
        for task_id in candidates
        if await db.scalar(select(func.pg_try_advisory_xact_lock(task_id)))
    ]
    if abandoned:
        await db.execute(
            update(LlmCall)
            .where(
                LlmCall.task_id.in_(abandoned),
                LlmCall.status.in_([LlmCallStatus.QUEUED, LlmCallStatus.RUNNING]),
            )
            .values(
                status=LlmCallStatus.FAILED,
                error="worker disconnected",
                finished_at=datetime.now(UTC),
            )
        )
        await db.execute(
            update(TaskStep)
            .where(TaskStep.task_id.in_(abandoned), TaskStep.status == TaskStepStatus.RUNNING)
            .values(status=TaskStepStatus.PENDING)
        )
        await db.execute(
            update(Task).where(Task.id.in_(abandoned)).values(status=TaskStatus.QUEUED)
        )
    await db.commit()
    return len(abandoned)
