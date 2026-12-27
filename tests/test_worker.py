"""The worker with a fake model: claim, run, retry, fail, cancel, recover."""

import json
from pathlib import Path

import pytest
import yaml
from sqlalchemy import create_engine, delete, select, text
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine

from autolab.config import Settings
from autolab.control.executor import Executor, claim_next_task, clean_up_logs, recover_tasks
from autolab.control.runner import output_path
from autolab.db.models import (
    LlmCall,
    LlmResponse,
    LogDeletion,
    Model,
    Pipeline,
    PipelineVersion,
    Task,
    TaskStep,
    Workspace,
)
from autolab.db.models.enums import (
    FinishReason,
    LlmCallStatus,
    ModelSizeClass,
    TaskStatus,
    TaskStepStatus,
)
from autolab.logstore import FileLogStore
from autolab_engine.gateway import GatewayError, GenerateRequest
from tests.fakes import FakeAdapter

QUERIES = json.dumps({"queries": ["why is the sky blue"]})

PLAN_STEP = {
    "id": "plan",
    "kind": "plan",
    "llm": {
        "prompt": "Task: {{ task.input }}\nWrite search queries.",
        "output": {
            "type": "object",
            "required": ["queries"],
            "properties": {"queries": {"type": "array", "items": {"type": "string"}}},
        },
    },
    "summary": "{{ output.queries | length }} queries",
}


def pipeline_file(folder: Path, steps: list[dict]) -> None:
    """A test version of 'creative_writing' (the name must exist in the DB)."""
    data = {
        "pipeline": "creative_writing",
        "version": "1.0.0",
        "evidence": "none",
        "steps": steps,
    }
    path = folder / "creative_writing" / "1.0.0.yaml"
    path.parent.mkdir(parents=True)
    path.write_text(yaml.safe_dump(data))


@pytest.fixture
def setup(settings: Settings, session_factory, tmp_path: Path):
    """make(steps, answer) -> (worker, fake adapter, task id), after sync."""

    async def make(steps: list[dict], answer) -> tuple[Executor, FakeAdapter, int]:
        folder = tmp_path / "pipelines"
        pipeline_file(folder, steps)
        settings.pipelines_dir = str(folder)
        adapter = FakeAdapter(answer)
        worker = Executor(
            session_factory, settings, FileLogStore(tmp_path / "logs"), {"ollama": adapter}
        )
        await worker.start()
        async with session_factory() as db:
            pipeline_id = await db.scalar(
                select(Pipeline.id).where(Pipeline.name == "creative_writing")
            )
            version_id = await db.scalar(
                select(PipelineVersion.id).where(PipelineVersion.pipeline_id == pipeline_id)
            )
            workspace = Workspace(name="Lab")
            model = Model(provider_id=1, name="fake-model", context_length=4096)
            db.add_all([workspace, model])
            await db.flush()
            task = Task(
                workspace_id=workspace.id,
                pipeline_version_id=version_id,
                model_id=model.id,
                title="Sky",
                input="Why is the sky blue?",
                status=TaskStatus.QUEUED,
            )
            db.add(task)
            await db.commit()
            return worker, adapter, task.id

    return make


async def test_run_task(setup, db: AsyncSession, settings: Settings) -> None:
    worker, adapter, task_id = await setup([PLAN_STEP], lambda _: QUERIES)

    assert await worker.run_once() is True
    assert await worker.run_once() is False  # queue is empty now

    task = await db.get(Task, task_id)
    await db.refresh(task)
    assert task.status == TaskStatus.IN_REVIEW
    step = await db.get(TaskStep, (task_id, 0))
    await db.refresh(step)
    assert (step.status, step.summary) == (TaskStepStatus.DONE, "1 queries")
    output = json.loads(output_path(settings, task_id, 0, "plan").read_text())
    assert output == {"queries": ["why is the sky blue"]}

    # The prompt was rendered with the task input.
    assert "Why is the sky blue?" in adapter.requests[0].messages[-1].content
    call = await db.scalar(select(LlmCall).where(LlmCall.task_id == task_id))
    assert call.status == LlmCallStatus.DONE
    response = await db.get(LlmResponse, call.id)
    assert (response.input_tokens, response.valid_json) == (12, True)
    log = await worker.log_store.get(call.id)
    assert log["response"]["text"] == QUERIES


async def test_retry_after_invalid_answer(setup, db: AsyncSession) -> None:
    answers = iter(["not json", QUERIES])
    worker, _, task_id = await setup([PLAN_STEP], lambda _: next(answers))
    await worker.run_once()

    calls = (await db.scalars(select(LlmCall).order_by(LlmCall.id))).all()
    assert [c.attempt for c in calls] == [1, 2]
    valid = [(await db.get(LlmResponse, c.id)).valid_json for c in calls]
    assert valid == [False, True]
    assert (await db.get(Task, task_id)).status == TaskStatus.IN_REVIEW


async def test_step_fails(setup, db: AsyncSession) -> None:
    worker, _, task_id = await setup([PLAN_STEP], lambda _: "{}")  # never matches
    await worker.run_once()

    task = await db.get(Task, task_id)
    await db.refresh(task)
    assert task.status == TaskStatus.FAILED
    step = await db.get(TaskStep, (task_id, 0))
    await db.refresh(step)
    assert step.status == TaskStepStatus.PENDING
    assert step.summary == "Failed: the model gave no valid answer"


async def test_model_down(setup, db: AsyncSession) -> None:
    def down(_: GenerateRequest) -> str:
        raise GatewayError("connection refused")

    worker, _, task_id = await setup([PLAN_STEP], down)
    await worker.run_once()

    calls = (await db.scalars(select(LlmCall))).all()
    assert [(c.status, c.error) for c in calls] == [
        (LlmCallStatus.FAILED, "The model did not answer"),
        (LlmCallStatus.FAILED, "The model did not answer"),
    ]
    assert (await db.get(Task, task_id)).status == TaskStatus.FAILED


async def test_cancel_between_steps(setup, db: AsyncSession, session_factory) -> None:
    task_ids: list[int] = []

    def cancel_then_answer(_: GenerateRequest) -> str:
        # The user cancels while the first step is running.
        task_ids.append(1)
        return QUERIES

    second = PLAN_STEP | {"id": "plan_again"}
    worker, _, task_id = await setup([PLAN_STEP, second], cancel_then_answer)

    original = worker.runner._run_step

    async def run_step(task, pipeline, index, step, note, outputs, services, lease):
        result = await original(task, pipeline, index, step, note, outputs, services, lease)
        if index == 0:
            async with session_factory() as s:
                await s.execute(
                    text("UPDATE tasks SET status = 'cancelled' WHERE id = :id"), {"id": task_id}
                )
                await s.commit()
        return result

    worker.runner._run_step = run_step
    await worker.run_once()

    steps = (await db.scalars(select(TaskStep).order_by(TaskStep.step_index))).all()
    for step in steps:
        await db.refresh(step)
    assert [s.status for s in steps] == [TaskStepStatus.DONE, TaskStepStatus.PENDING]
    assert len(task_ids) == 1  # the second step never called the model
    task = await db.get(Task, task_id)
    await db.refresh(task)
    assert task.status == TaskStatus.CANCELLED


async def test_recover_after_crash(setup, db: AsyncSession) -> None:
    worker, _, task_id = await setup([PLAN_STEP], lambda _: QUERIES)
    async with worker.session_factory() as s:
        await claim_next_task(s)  # the old worker took it ...
        s.add(TaskStep(task_id=task_id, step_index=0, status=TaskStepStatus.RUNNING))
        s.add(
            LlmCall(task_id=task_id, step_index=0, model_id=(await s.get(Task, task_id)).model_id)
        )
        await s.commit()  # ... and crashed here

    async with worker.session_factory() as s:
        assert await recover_tasks(s) == 1
        assert (
            await s.scalar(select(LlmCall.status).where(LlmCall.task_id == task_id))
            == LlmCallStatus.FAILED
        )
    task = await db.get(Task, task_id)
    await db.refresh(task)
    assert task.status == TaskStatus.QUEUED

    await worker.run_once()  # runs again from the pending step
    await db.refresh(task)
    assert task.status == TaskStatus.IN_REVIEW


async def test_log_cleanup(setup, db: AsyncSession) -> None:
    worker, _, task_id = await setup([PLAN_STEP], lambda _: QUERIES)
    await worker.run_once()
    call_id = await db.scalar(select(LlmCall.id).where(LlmCall.task_id == task_id))
    assert await worker.log_store.get(call_id) is not None

    # Deleting the task fills the log_deletions outbox (DB trigger).
    await db.execute(delete(Task).where(Task.id == task_id))
    await db.commit()
    assert await db.get(LogDeletion, call_id) is not None

    assert await clean_up_logs(db, worker.log_store) == 1
    assert await worker.log_store.get(call_id) is None
    assert await db.scalar(select(LogDeletion)) is None


async def test_two_workers_never_take_the_same_task(migrated_db: str) -> None:
    """SKIP LOCKED with two real connections and committed rows."""
    sync_engine = create_engine(migrated_db)
    with sync_engine.begin() as conn:
        workspace_id = conn.execute(
            text("INSERT INTO workspaces (name) VALUES ('skip-locked') RETURNING id")
        ).scalar()
        model_id = conn.execute(
            text(
                "INSERT INTO models (provider_id, name, context_length) "
                "VALUES (1, 'skip-locked-model', 1000) RETURNING id"
            )
        ).scalar()
        version_id = conn.execute(
            text(
                "INSERT INTO pipeline_versions "
                "(pipeline_id, version_name, version_code, file_path, file_hash) "
                "VALUES (1, '99.0.0', 99, 'x', 'x') RETURNING id"
            )
        ).scalar()
        for title in ("first", "second"):
            conn.execute(
                text(
                    "INSERT INTO tasks (workspace_id, pipeline_version_id, model_id, "
                    "title, input, status) VALUES (:w, :v, :m, :t, 'q', 'queued')"
                ),
                {"w": workspace_id, "v": version_id, "m": model_id, "t": title},
            )
    engine = create_async_engine(migrated_db)
    try:
        async with AsyncSession(engine) as worker_a, AsyncSession(engine) as worker_b:
            # Executor A locks the oldest queued task and has not committed yet.
            locked = await worker_a.scalar(
                select(Task.id)
                .where(Task.status == TaskStatus.QUEUED, Task.workspace_id == workspace_id)
                .order_by(Task.created_at, Task.id)
                .limit(1)
                .with_for_update(skip_locked=True)
            )
            assert locked is not None
            await worker_b.execute(text("SET LOCAL lock_timeout = '2s'"))
            async with AsyncSession(engine) as owner:
                taken_by_b = await claim_next_task(worker_b, owner)
                assert taken_by_b is not None and taken_by_b != locked
                async with AsyncSession(engine) as recovering:
                    assert await recover_tasks(recovering) == 0
                await owner.rollback()
                assert await recover_tasks(worker_b) == 1
                assert await claim_next_task(worker_b) == taken_by_b
            assert taken_by_b is not None and taken_by_b != locked
            await worker_a.rollback()
            # Once A releases its lock, the skipped row is available again.
            assert await claim_next_task(worker_b) == locked
            assert await claim_next_task(worker_b) is None
    finally:
        await engine.dispose()
        with sync_engine.begin() as conn:
            conn.execute(text("DELETE FROM tasks WHERE workspace_id = :w"), {"w": workspace_id})
            conn.execute(text("DELETE FROM workspaces WHERE id = :w"), {"w": workspace_id})
            conn.execute(text("DELETE FROM pipeline_versions WHERE id = :v"), {"v": version_id})
            conn.execute(text("DELETE FROM models WHERE id = :m"), {"m": model_id})
        sync_engine.dispose()


async def test_cut_answer_retried_with_more_room(setup, db: AsyncSession) -> None:
    answers = iter(['{"queries": ["why is', QUERIES])
    worker, adapter, task_id = await setup([PLAN_STEP], lambda _: next(answers))
    adapter.finish_reasons = [FinishReason.LENGTH, FinishReason.STOP]
    await worker.run_once()

    # The default limit is 512; the second attempt gets twice as much.
    assert [r.params["max_tokens"] for r in adapter.requests] == [512, 1024]
    assert (await db.get(Task, task_id)).status == TaskStatus.IN_REVIEW

    # The budget report (a view) sees both calls.
    row = (
        await db.execute(text("SELECT * FROM llm_step_budgets WHERE model_name = 'fake-model'"))
    ).one()
    assert (row.pipeline_name, row.step_index, row.revise_step) == ("creative_writing", 0, False)
    assert (row.calls, row.failed_calls, row.avg_limit) == (2, 0, 768)
    assert (row.max_output_tokens, row.cut_share, row.invalid_share) == (5, 0.5, 0.5)


async def test_limit_lowered_to_fit_the_window(setup, db: AsyncSession) -> None:
    step = {**PLAN_STEP, "llm": {**PLAN_STEP["llm"], "max_tokens": 8000}}
    worker, adapter, _ = await setup([step], lambda _: QUERIES)
    await worker.run_once()

    sent = adapter.requests[0].params["max_tokens"]
    assert 4000 < sent < 4096  # the window of the fake model, minus the prompt
    call = await db.scalar(select(LlmCall))
    assert call.params["max_tokens"] == sent


async def test_prompt_too_long_fails_at_once(setup, db: AsyncSession) -> None:
    step = {**PLAN_STEP, "llm": {**PLAN_STEP["llm"], "prompt": "word " * 4000}}
    worker, adapter, task_id = await setup([step], lambda _: QUERIES)
    await worker.run_once()

    assert adapter.requests == []  # never sent
    calls = (await db.scalars(select(LlmCall))).all()
    assert len(calls) == 1  # no second attempt
    assert calls[0].status == LlmCallStatus.FAILED
    assert calls[0].error.startswith("The prompt is too long")
    step_row = await db.get(TaskStep, (task_id, 0))
    await db.refresh(step_row)
    assert step_row.summary.startswith("Failed: the prompt is too long")


async def test_thinking_model_gets_room_to_think(setup, db: AsyncSession) -> None:
    worker, adapter, _ = await setup([PLAN_STEP], lambda _: QUERIES)
    model = await db.scalar(select(Model).where(Model.name == "fake-model"))
    model.size_class = ModelSizeClass.MEDIUM_THINK
    model.reasoning_tokens = 2000
    model.max_output_tokens = 2400
    await db.commit()
    await worker.run_once()

    # 512 for the answer + 2000 to think, then the model's own cap.
    assert adapter.requests[0].params["max_tokens"] == 2400


async def test_config_follows_the_model_size(setup, db: AsyncSession) -> None:
    llm = {**PLAN_STEP["llm"], "prompt": "Write {{ config.max_queries }} queries."}
    step = {**PLAN_STEP, "config": {"max_queries": {"small": 2, "medium": 5}}, "llm": llm}
    worker, adapter, _ = await setup([step], lambda _: QUERIES)
    model = await db.scalar(select(Model).where(Model.name == "fake-model"))
    model.size_class = ModelSizeClass.MEDIUM_THINK  # no medium_think key: medium
    await db.commit()
    await worker.run_once()

    assert "Write 5 queries." in adapter.requests[0].messages[-1].content


async def test_attached_prompt_is_not_rendered_as_template(setup, db):
    from autolab.db.models.tasks import TaskResource, WorkspaceResource

    worker, adapter, task_id = await setup([PLAN_STEP], lambda _: QUERIES)
    task = await db.get(Task, task_id)
    for kind, content in [("skill", "Keep it brief."), ("context", "Literal {{ 7 * 7 }}")]:
        resource = WorkspaceResource(
            workspace_id=task.workspace_id, kind=kind, name=kind, content=content
        )
        db.add(resource)
        await db.flush()
        db.add(
            TaskResource(workspace_id=task.workspace_id, task_id=task_id, resource_id=resource.id)
        )
    await db.commit()
    assert await worker.run_once()
    prompt = adapter.requests[0].messages[-1].content
    assert "Keep it brief." in prompt and "Literal {{ 7 * 7 }}" in prompt


@pytest.fixture
async def pool(migrated_db, settings, tmp_path):
    """Three workers and two committed tasks on independent PostgreSQL connections."""
    import asyncio

    from autolab.db.engine import make_session_factory

    engine = create_async_engine(migrated_db)
    sessions = make_session_factory(engine)
    folder = tmp_path / "pool"
    pipeline_file(folder, [PLAN_STEP])
    settings.pipelines_dir = str(folder)
    ready = asyncio.Event()
    release = asyncio.Event()
    seen = []

    class BlockingAdapter(FakeAdapter):
        async def generate(self, request):
            seen.append(request.messages[-1].content)
            if len(seen) == 2:
                ready.set()
            await release.wait()
            return await super().generate(request)

    def make_worker():
        return Executor(
            sessions,
            settings,
            FileLogStore(tmp_path / "pool-logs"),
            {"ollama": BlockingAdapter(lambda _: QUERIES)},
        )

    workers = [make_worker() for _ in range(3)]
    try:
        await asyncio.gather(workers[0].start(), workers[1].start())
        async with sessions() as db:
            version = await db.scalar(
                select(PipelineVersion)
                .join(Pipeline)
                .where(Pipeline.name == "creative_writing", PipelineVersion.version_name == "1.0.0")
            )
            ws = Workspace(name="parallel")
            model = Model(name="pool-demo", provider_id=1, context_length=4096)
            db.add_all([ws, model])
            await db.flush()
            jobs = [
                Task(
                    workspace_id=ws.id,
                    pipeline_version_id=version.id,
                    model_id=model.id,
                    title=label,
                    input=label,
                    status=TaskStatus.QUEUED,
                )
                for label in ("alpha", "beta")
            ]
            db.add_all(jobs)
            await db.commit()
            ids = [task.id for task in jobs]
        yield workers, ready, release, seen, sessions, ids
    finally:
        release.set()
        for worker in workers:
            await worker.http.aclose()
        async with sessions() as db:
            if "ids" in locals():
                call_ids = list(
                    await db.scalars(select(LlmCall.id).where(LlmCall.task_id.in_(ids)))
                )
                await db.execute(delete(Task).where(Task.id.in_(ids)))
                await db.execute(delete(LogDeletion).where(LogDeletion.call_id.in_(call_ids)))
                await db.delete(ws)
                await db.delete(model)
                await db.delete(version)
                await db.commit()
        await engine.dispose()


async def test_two_live_workers_share_queue_and_survive_peer_start(pool):
    """Both tasks reach the model before either returns. Restart cannot steal a live task."""
    import asyncio

    workers, ready, release, seen, sessions, ids = pool
    running = [asyncio.create_task(w.run_once()) for w in workers[:2]]
    try:
        await asyncio.wait_for(ready.wait(), timeout=8)
        assert len(set(seen)) == 2
        await workers[2].start()
        assert await workers[2].run_once() is False
        async with sessions() as db:
            assert (
                list(await db.scalars(select(LlmCall.status).where(LlmCall.task_id.in_(ids))))
                == [LlmCallStatus.RUNNING] * 2
            )
        release.set()
        assert await asyncio.gather(*running) == [True, True]
        async with sessions() as db:
            assert (
                list(await db.scalars(select(Task.status).where(Task.id.in_(ids))))
                == [TaskStatus.IN_REVIEW] * 2
            )
    finally:
        release.set()
        await asyncio.gather(*running, return_exceptions=True)


async def test_jetstream_balances_work_across_workers(pool, broker, settings, start_workers):
    import asyncio

    from autolab.dispatch import Dispatcher

    workers, ready, release, seen, sessions, ids = pool
    settings.pool_limits = {"default": 2}
    await broker.provision(settings.pool_limits)
    dispatch = Dispatcher()
    # Startup repair must discover both commits even with no API notification.
    running = [asyncio.create_task(dispatch.serve(sessions, broker, settings))]
    control = workers[0]
    await start_workers(control, 2, api="ollama")

    async def serve():
        async with asyncio.TaskGroup() as jobs:
            await control.consume(broker, "default", jobs)

    running.append(asyncio.create_task(serve()))
    try:
        async with asyncio.timeout(8):
            await ready.wait()
            assert len(set(seen)) == 2
            await workers[2].start()
            info = await broker.js.consumer_info(broker.jobs, "default")
            assert info.num_ack_pending == 2 and info.num_pending == 0
            async with sessions() as db:
                assert (
                    list(await db.scalars(select(Task.status).where(Task.id.in_(ids))))
                    == [TaskStatus.RUNNING] * 2
                )
            release.set()
            while (await broker.js.stream_info(broker.jobs)).state.messages:
                await asyncio.sleep(0.02)
            async with sessions() as db:
                assert (
                    list(await db.scalars(select(Task.status).where(Task.id.in_(ids))))
                    == [TaskStatus.IN_REVIEW] * 2
                )
            assert len(seen) == 2
    finally:
        release.set()
        for loop in running:
            loop.cancel()
        results = await asyncio.gather(*running, return_exceptions=True)
        for result in results:
            if isinstance(result, Exception):
                raise result


async def test_repair_after_missed_publish_and_stale_delivery(
    broker, setup, session_factory, settings, db, start_workers
):
    from autolab.dispatch import Dispatcher

    worker, adapter, task_id = await setup([PLAN_STEP], lambda _: QUERIES)
    await start_workers(worker, 1)
    dispatch = Dispatcher()
    events = await broker.js.subscribe(f"{broker.events}.*", ordered_consumer=True)
    sub = await broker.js.pull_subscribe_bind(stream=broker.jobs, consumer="default")
    try:
        # A committed row with no notification, as after an API crash.
        await dispatch.publish_queued(session_factory, broker, settings)
        await dispatch.publish_queued(session_factory, broker, settings)
        (msg,) = await sub.fetch(1, timeout=1)
        await worker.handle(broker, msg)
        history = [json.loads((await events.next_msg(timeout=1)).data) for _ in range(3)]
        assert [e["status"] for e in history] == ["queued", "running", "in_review"]
        assert {e["run"] for e in history} == {"new"}
        assert history[1]["worker"] == "worker0"
        assert all(set(e) == {"task_id", "status", "at", "pool", "worker", "run"} for e in history)
        task = await db.get(Task, task_id)
        await db.refresh(task)
        assert task.status == TaskStatus.IN_REVIEW
        task.status = TaskStatus.QUEUED
        await db.commit()
        # A delayed publisher still has the first generation in memory.
        await broker.enqueue("default", task_id, None)
        await dispatch.publish_queued(session_factory, broker, settings)
        (old,) = await sub.fetch(1, timeout=1)
        await worker.handle(broker, old)
        await db.refresh(task)
        assert task.status == TaskStatus.QUEUED and len(adapter.requests) == 1
        (revision,) = await sub.fetch(1, timeout=1)
        assert revision.subject != old.subject
        await worker.handle(broker, revision)
        await db.refresh(task)
        assert task.status == TaskStatus.IN_REVIEW
    finally:
        await worker.http.aclose()


async def test_disconnect_reassigns_one_interrupted_task(broker, pool, start_workers, settings):
    import asyncio

    from autolab.config import GatewayLimit
    from autolab.control.scheduler import Registry
    from autolab.dispatch import Dispatcher

    executors, _, release, seen, sessions, ids = pool
    task_id = ids[0]
    settings.gateway_limits = {1: GatewayLimit(concurrent=1, rpm=10)}
    control = executors[0]
    control.registry = Registry(settings)
    workers = await start_workers(control, 2, api="ollama")
    await Dispatcher().publish_queued(sessions, broker, settings, task_id)
    sub = await broker.js.pull_subscribe_bind(stream=broker.jobs, consumer="default")
    async with asyncio.timeout(6):
        (msg,) = await sub.fetch(1, timeout=1)
        async with asyncio.TaskGroup() as jobs:
            jobs.create_task(control.handle(broker, msg))
            while not seen:
                await asyncio.sleep(0.01)
            (name,) = control.registry.active
            workers[int(name[-1])].cancel()

        assert not control.registry.active
        release.set()
        (retry,) = await sub.fetch(1, timeout=1)
        assert retry.subject != msg.subject
        await control.handle(broker, retry)
        async with sessions() as db:
            assert (await db.get(Task, task_id)).status == TaskStatus.IN_REVIEW
            assert list(
                await db.scalars(
                    select(LlmCall.status).where(LlmCall.task_id == task_id).order_by(LlmCall.id)
                )
            ) == [LlmCallStatus.FAILED, LlmCallStatus.DONE]
            restored = Registry(settings)
            await restored.restore(db)
            assert len(restored.windows[1].starts) == 2
        assert not control.registry.active


async def test_old_session_cannot_finish_a_newer_run(setup, session_factory, db):
    from datetime import UTC, datetime, timedelta

    from autolab.control.remote import Disconnected
    from autolab.control.scheduler import Lease, Window

    control, _, task_id = await setup([PLAN_STEP], lambda _: QUERIES)
    try:
        started = datetime.now(UTC)
        task = await db.get(Task, task_id)
        task.status = TaskStatus.RUNNING
        task.started_at = started
        await db.commit()
        old = Lease(None, task_id, 1, Window(), started - timedelta(seconds=1))
        with pytest.raises(Disconnected):
            await control.runner._finish(task_id, old)
        await db.refresh(task)
        assert task.status == TaskStatus.RUNNING and task.started_at == started
    finally:
        await control.http.aclose()


async def test_worker_side_compatible_api(
    broker, setup, session_factory, start_workers, db, settings
):
    from autolab.db.models import ModelProvider
    from autolab.dispatch import Dispatcher

    control, adapter, task_id = await setup([PLAN_STEP], lambda _: QUERIES)
    provider = await db.get(ModelProvider, 1)
    provider.adapter = "openai_compatible"
    await db.commit()
    control.llm.adapters = {provider.adapter: adapter}
    try:
        await start_workers(control, 1, api=provider.adapter)
        await Dispatcher().publish_queued(session_factory, broker, settings)
        sub = await broker.js.pull_subscribe_bind(stream=broker.jobs, consumer="default")
        (delivery,) = await sub.fetch(1, timeout=1)
        await control.handle(broker, delivery)
        assert (await db.get(Task, task_id)).status == TaskStatus.IN_REVIEW
        assert adapter.requests[0].base_url == "http://worker.test/v1"
        assert adapter.requests[0].secret_id is None
    finally:
        await control.http.aclose()


async def test_cancel_stalled_worker_without_event(
    pool, broker, start_workers, settings, monkeypatch
):
    """Real JetStream and socket. Telemetry continues but no step reply or cancel event."""
    import asyncio

    from autolab.dispatch import Dispatcher
    from autolab.recovery import cancel_steps
    from autolab.worker.main import Channel
    from tests.test_control import registration

    workers, _, release, _, sessions, ids = pool
    control = workers[0]
    stalled = asyncio.Event()
    real = Channel.execute

    async def execute(channel):
        if channel.settings.worker_id != "worker0":
            return await real(channel)
        await channel.receive()
        stalled.set()
        while True:
            await channel.socket.send(json.dumps({"stats": registration("worker0")["stats"]}))
            await asyncio.sleep(0.05)

    monkeypatch.setattr(Channel, "execute", execute)
    await start_workers(control, 2)
    control.registry.peers["worker0"].stats.cpu_percent = 0
    control.registry.peers["worker1"].stats.cpu_percent = 100
    sub = await broker.js.pull_subscribe_bind(stream=broker.jobs, consumer="default")

    async def deliver(tid):
        await Dispatcher().publish_queued(sessions, broker, settings, tid)
        (msg,) = await sub.fetch(1, timeout=1)
        await control.handle(broker, msg)

    async with asyncio.timeout(7):
        first = asyncio.create_task(deliver(ids[0]))
        try:
            await stalled.wait()
            async with sessions() as db:
                task = await db.get(Task, ids[0], with_for_update=True)
                await cancel_steps(db, task.id)
                task.status = TaskStatus.CANCELLED
                await db.commit()
            await asyncio.wait_for(first, 3.5)
            assert not control.registry.active
            release.set()
            await deliver(ids[1])
            async with sessions() as db:
                assert (await db.get(TaskStep, (ids[0], 0))).status == TaskStepStatus.PENDING
                assert (await db.get(Task, ids[1])).status == TaskStatus.IN_REVIEW
        finally:
            first.cancel()
            await asyncio.gather(first, return_exceptions=True)


async def test_repeated_loss_stops_requeue(setup, db):
    worker, _, tid = await setup([PLAN_STEP], lambda _: QUERIES)
    for count in range(1, 4):
        assert await claim_next_task(db) == tid
        await recover_tasks(db, timeout_task=tid)
        task = await db.get(Task, tid, populate_existing=True)
        assert task.interruptions == count
    assert task.status == TaskStatus.FAILED and task.failure_code == "worker_timeout"
    assert await claim_next_task(db) is None
    await worker.http.aclose()


async def test_missing_pipeline_has_failure_before_first_step(setup, db):
    worker, _, tid = await setup([PLAN_STEP], lambda _: QUERIES)
    task = await db.get(Task, tid)
    version = await db.get(PipelineVersion, task.pipeline_version_id)
    Path(version.file_path).unlink()
    await worker.run_once()
    await db.refresh(task)
    assert task.failure_code == "pipeline" and task.status == TaskStatus.FAILED
    await worker.http.aclose()


async def test_delete_uses_current_state_in_both_commit_orders(pool):
    from autolab.db.models import User
    from autolab.errors import AppError
    from autolab.services import tasks

    _, _, _, _, sessions, ids = pool
    async with sessions() as reader, sessions() as writer:
        owner = User(email="race@example.test", username="test-race", display_name="Owner")
        reader.add(owner)
        await reader.flush()
        task = await reader.get(Task, ids[0])
        ws = await reader.get(Workspace, task.workspace_id)
        ws.owner_id = owner.id
        await reader.commit()
        try:
            view, access = await tasks.load_task(reader, ids[0], owner)
            assert await claim_next_task(writer) == ids[0]
            with pytest.raises(AppError) as conflict:
                await tasks.delete_task(reader, view, access)
            assert conflict.value.code == "task_running"
            await reader.commit()
            view, access = await tasks.load_task(reader, ids[1], owner)
            await tasks.delete_task(reader, view, access)
            assert await claim_next_task(writer) is None
        finally:
            await reader.delete(owner)
            await reader.commit()


async def test_shared_provider_slot_only_during_calls(pool, broker, start_workers, settings):
    import asyncio

    from autolab.config import GatewayLimit
    from autolab.control.scheduler import Registry
    from autolab.dispatch import Dispatcher

    workers, _, release, seen, sessions, ids = pool
    control = workers[0]
    settings.pool_limits = {"default": 2}
    settings.gateway_limits = {1: GatewayLimit(concurrent=1)}
    control.registry = Registry(settings)
    await start_workers(control, 2)
    sub = await broker.js.pull_subscribe_bind(stream=broker.jobs, consumer="default")
    for tid in ids:
        await Dispatcher().publish_queued(sessions, broker, settings, tid)
    # Both tasks reach their first question before either may start a model call.
    first = asyncio.Event()
    real = control.llm.call

    async def synchronized(**kwargs):
        if not first.is_set():
            first.set()
            while len(control.registry.active) < 2:
                await asyncio.sleep(0.01)
        return await real(**kwargs)

    control.llm.call = synchronized
    async with asyncio.timeout(7), asyncio.TaskGroup() as jobs:
        for _ in ids:
            (msg,) = await sub.fetch(1, timeout=1)
            jobs.create_task(control.handle(broker, msg))
        while not seen or not any(a.waiting_for_quota for a in control.registry.active.values()):
            await asyncio.sleep(0.01)
        assert len(seen) == 1 and control.registry.occupied(1) == 1
        release.set()
    assert len(seen) == 2 and control.registry.occupied(1) == 0


async def test_cancel_during_hosted_generation_keeps_only_provider_slot(
    pool, broker, start_workers, settings
):
    import asyncio

    from autolab.config import GatewayLimit
    from autolab.control.scheduler import Registry
    from autolab.dispatch import Dispatcher
    from autolab.recovery import cancel_steps

    workers, _, release, seen, sessions, ids = pool
    control = workers[0]
    settings.gateway_limits = {1: GatewayLimit(concurrent=1)}
    control.registry = Registry(settings)
    await start_workers(control, 1)
    sub = await broker.js.pull_subscribe_bind(stream=broker.jobs, consumer="default")
    await Dispatcher().publish_queued(sessions, broker, settings, ids[0])
    (msg,) = await sub.fetch(1, timeout=1)
    async with asyncio.timeout(6), asyncio.TaskGroup() as jobs:
        handle = jobs.create_task(control.handle(broker, msg))
        while not seen:
            await asyncio.sleep(0.01)
        async with sessions() as db:
            task = await db.get(Task, ids[0], with_for_update=True)
            task.status = TaskStatus.CANCELLED
            await cancel_steps(db, task.id)
            await db.commit()
        await handle
        assert not control.registry.active and control.registry.occupied(1) == 1
        release.set()
        while control.registry.occupied(1):
            await asyncio.sleep(0.01)
        async with sessions() as db:
            call = await db.scalar(select(LlmCall).where(LlmCall.task_id == ids[0]))
            assert call.status == LlmCallStatus.CANCELLED
            assert await db.get(LlmResponse, call.id) is None
            assert (await control.log_store.get(call.id))["response"] is None


@pytest.mark.parametrize("archive_first", [True, False])
@pytest.mark.parametrize("reject", [True, False], ids=["reject", "queue"])
async def test_archive_serializes_with_queue(pool, archive_first, reject, settings, tmp_path):
    """Both requests read the original workspace. Whichever locks it first wins."""
    import asyncio

    from autolab.db.models import User, Work, WorkRevision
    from autolab.db.models.enums import ReviewResult
    from autolab.errors import AppError
    from autolab.services import reviews, tasks, workspaces
    from autolab.services.permissions import lock_workspace

    async def submit(db, view, access):
        if reject:
            return await reviews.add_review(
                db, settings, view, access, ReviewResult.REJECTED, "Revise", 1
            )
        return await tasks.queue(db, view, access)

    _, _, _, _, sessions, ids = pool
    async with sessions() as left, sessions() as right:
        owner = User(email="archive@example.test", username="archive", display_name="Owner")
        left.add(owner)
        await left.flush()
        task = await left.get(Task, ids[0])
        task.status = TaskStatus.IN_REVIEW if reject else TaskStatus.DRAFT
        if reject:
            path = tmp_path / "revision.md"
            path.write_text("Ready for review")
            left.add(Work(task_id=task.id))
            await left.flush()
            left.add(WorkRevision(task_id=task.id, revision=1, file_path=str(path)))
        (await left.get(Task, ids[1])).status = TaskStatus.DRAFT
        ws = await left.get(Workspace, task.workspace_id)
        ws.owner_id = owner.id
        await left.commit()
        try:
            view, access = await tasks.load_task(left, ids[0], owner)
            other, second = await tasks.load_task(right, ids[0], await right.get(User, owner.id))
            await lock_workspace(left, access)
            contender = asyncio.create_task(
                submit(right, other, second) if archive_first else workspaces.archive(right, second)
            )
            await asyncio.sleep(0.02)
            assert not contender.done()
            if archive_first:
                await workspaces.archive(left, access)
            else:
                await submit(left, view, access)
            with pytest.raises(AppError) as error:
                await asyncio.wait_for(contender, 2)
            assert error.value.code == ("workspace_archived" if archive_first else "workspace_busy")
        finally:
            await right.rollback()
            await left.execute(delete(Task).where(Task.id == ids[0]))
            await left.delete(owner)
            await left.commit()
