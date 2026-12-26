"""Real JetStream and PostgreSQL. All model calls stay inside the fake adapter."""

import nats
import pytest
from pydantic import ValidationError

from autolab.config import Settings
from autolab.db.models import Task
from autolab.db.models.enums import TaskStatus
from tests.test_tasks import new_task, workspace


def test_reject_invalid_routes():
    for options in [
        {"pool_limits": {"default": 0}},
        {"provider_pools": {1: "missing"}},
        {"pool_limits": {"gpu.*": 1}},
        {"gateway_limits": {1: {"concurrent": 0}}},
    ]:
        with pytest.raises(ValidationError):
            Settings(_env_file=None, database_url="unused", **options)


async def pull(broker, pool="default"):
    return await broker.js.pull_subscribe_bind(stream=broker.jobs, consumer=pool)


async def test_deferred_job_does_not_hide_later_work(broker):
    await broker.provision({"default": 1, "other": 2})
    assert await broker.enqueue("default", 1, None)
    assert not await broker.enqueue("default", 1, None)
    assert await broker.enqueue("default", 2, None)
    assert await broker.enqueue("other", 3, None)
    a, b, other = await pull(broker), await pull(broker), await pull(broker, "other")
    (first,) = await a.fetch(1, timeout=1)
    assert first.subject.endswith(".default.1.new") and not first.data
    await first.nak(delay=0.3)
    (second,) = await b.fetch(1, timeout=1)
    assert second.subject.endswith(".default.2.new")
    await second.ack_sync()
    (third,) = await other.fetch(1, timeout=1)
    assert third.subject.endswith(".other.3.new")
    await third.ack_sync()
    (retry,) = await b.fetch(1, timeout=1)
    assert retry.subject == first.subject and retry.metadata.num_delivered == 2
    await retry.ack_sync()


async def test_api_cancelled_before_delivery(
    broker, client, make_user, catalog, db, session_factory, settings, tmp_path
):
    from autolab.control.executor import Executor
    from autolab.logstore import FileLogStore

    settings.provider_pools = {1: "gpu"}
    settings.pool_limits = {"default": 1, "gpu": 1}
    await broker.provision(settings.pool_limits)
    ann = await make_user("ann")
    task = await new_task(client, await workspace(client, ann), ann, catalog)
    task_id = task.json()["id"]
    url = f"/api/v1/tasks/{task_id}"
    dispatcher = client._transport.app.state.dispatcher
    assert (await client.post(f"{url}/queue", headers=ann.headers)).status_code == 200
    assert dispatcher.changes.get_nowait() == (task_id, TaskStatus.QUEUED)
    await dispatcher.publish_queued(session_factory, broker, settings, task_id)
    sub = await pull(broker, "gpu")
    (msg,) = await sub.fetch(1, timeout=1)
    assert (await client.post(f"{url}/cancel", headers=ann.headers)).status_code == 200
    assert dispatcher.changes.get_nowait() == (task_id, TaskStatus.CANCELLED)
    worker = Executor(session_factory, settings, FileLogStore(tmp_path), {})
    try:
        await worker.handle(broker, msg, "gpu")
        assert (await db.get(Task, task_id)).status == TaskStatus.CANCELLED
        assert (await broker.js.stream_info(broker.jobs)).state.messages == 0
    finally:
        await worker.http.aclose()


async def test_heartbeat_keeps_slot_until_worker_disappears(broker, monkeypatch):
    monkeypatch.setattr("autolab.broker.ACK_WAIT", 0.6)
    await broker.provision({"default": 1})
    await broker.enqueue("default", 1, None)
    a, b = await pull(broker), await pull(broker)
    (first,) = await a.fetch(1, timeout=1)
    async with broker.heartbeat(first):
        with pytest.raises(nats.errors.TimeoutError):
            await b.fetch(1, timeout=1.1)
    # No final ACK. The same delivery goes to the next free worker.
    (retry,) = await b.fetch(1, timeout=2)
    assert retry.subject == first.subject and retry.metadata.num_delivered == 2
    await retry.ack_sync()
