"""Repair interrupted tasks while preserving active owners."""

from datetime import UTC, datetime

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from autolab.db.models import LlmCall, Task, TaskStep
from autolab.db.models.enums import LlmCallStatus, TaskStatus, TaskStepStatus


async def cancel_steps(db: AsyncSession, task_id: int) -> None:
    await db.execute(
        update(TaskStep)
        .where(TaskStep.task_id == task_id, TaskStep.status == TaskStepStatus.RUNNING)
        .values(status=TaskStepStatus.PENDING)
    )
    await db.execute(
        update(LlmCall)
        .where(
            LlmCall.task_id == task_id,
            LlmCall.status.in_([LlmCallStatus.QUEUED, LlmCallStatus.RUNNING]),
        )
        .values(status=LlmCallStatus.CANCELLED, finished_at=func.now())
    )


async def recover_tasks(db: AsyncSession, limit: int = 3, timeout_task: int | None = None) -> int:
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
        for task_id in abandoned:
            task = await db.get(Task, task_id, populate_existing=True)
            task.interruptions += 1
            if task.interruptions >= limit:
                task.status = TaskStatus.FAILED
                task.finished_at = datetime.now(UTC)
                task.failure_code = "worker_timeout" if task_id == timeout_task else "interrupted"
            else:
                task.status = TaskStatus.QUEUED
                task.queued_at = datetime.now(UTC)
    await db.commit()
    return len(abandoned)
