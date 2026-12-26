"""Owner, workspace, key store and worker boundaries. Never use real keys."""

import json
from time import monotonic

import httpx
import pytest
from sqlalchemy import select

from autolab.control.executor import Executor
from autolab.db.models import AccountGateway, LlmCall, ModelProvider, Pipeline, Task
from autolab.db.models.enums import TaskStatus
from autolab.logstore import FileLogStore
from autolab.services.gateways import NVIDIA, SYBIL
from tests.test_tasks import add_member, workspace
from tests.test_worker import PLAN_STEP, QUERIES, pipeline_file

API = "/api/v1"
G = API + "/gateways"


@pytest.fixture
def upstream(monkeypatch, tmp_path, settings):
    secrets, calls = {}, []
    attempts = []
    settings.gateway_store_url = "https://vault.test"
    token = tmp_path / "test-token"
    token.write_text("test-only")
    settings.gateway_token_file = str(token)

    async def handle(self, request):
        if request.url.host == "vault.test":
            ref = request.url.path.split("/")[-1]
            assert request.headers["X-Vault-Token"] == "test-only"
            if request.method == "POST":
                secrets[ref] = json.loads(request.content)["data"]
                return httpx.Response(200)
            if request.method == "DELETE":
                del secrets[ref]
                return httpx.Response(204)
            return httpx.Response(200, json={"data": {"data": secrets[ref]}})
        if request.url.path.endswith("/models"):
            assert "authorization" not in request.headers
            return httpx.Response(200, json={"data": [{"id": "test/chat", "context_length": 4096}]})
        attempts.append(monotonic())
        if len(attempts) == 1 and str(request.url).startswith(NVIDIA):
            return httpx.Response(429, headers={"Retry-After": "1"})
        calls.append(request)
        return httpx.Response(
            200, json={"choices": [{"message": {"content": QUERIES}, "finish_reason": "stop"}]}
        )

    monkeypatch.setattr(httpx.AsyncHTTPTransport, "handle_async_request", handle)
    return secrets, calls, attempts


@pytest.mark.parametrize(("endpoint", "root"), [("NVIDIA", NVIDIA), ("Sybil", SYBIL)])
async def test_gateway_lifecycle(
    client,
    make_user,
    db,
    session_factory,
    settings,
    tmp_path,
    upstream,
    endpoint,
    root,
    start_workers,
):
    secrets, calls, attempts = upstream
    owner, editor = await make_user("owner"), await make_user("editor")
    ws = await workspace(client, owner)
    other = await workspace(client, owner)
    await add_member(client, ws, owner, editor)
    cfg = {"endpoint": endpoint, "name": "Private chat", "api_key": "test-key-A"}
    response = await client.post(G, headers=editor.headers, json=cfg)
    assert response.status_code == 201, response.text
    pid = response.json()
    provider = await db.get(ModelProvider, pid)
    assert provider.secret_id in secrets and "test-key" not in str(provider.__dict__)
    assert (await client.get(G, headers=owner.headers)).json() == []
    listing = await client.get(G, headers=editor.headers)
    assert "test-key" not in listing.text and provider.secret_id not in listing.text
    catalog = await client.get(
        G + "/catalog", params={"endpoint": endpoint}, headers=editor.headers
    )
    assert catalog.json() == [{"name": "test/chat", "context_length": 4096}]
    path = f"{G}/{pid}"
    model = await client.post(path + "/models", headers=editor.headers, json=catalog.json()[0])
    assert model.status_code == 201, model.text
    mid = model.json()
    grant = f"{path}/workspaces/{ws}"
    assert (await client.put(grant, headers=editor.headers)).status_code == 403
    assert (await client.put(grant, headers=owner.headers)).status_code == 404
    await client.put(
        f"{API}/workspaces/{ws}/members/{editor.id}/roles/editor", headers=owner.headers
    )
    assert (await client.put(grant, headers=editor.headers)).status_code == 204
    assert (await client.get(API + "/models")).json() == []
    assert (
        await client.get(f"{API}/models?workspace_id={other}", headers=owner.headers)
    ).json() == []
    models = await client.get(f"{API}/models?workspace_id={ws}", headers=owner.headers)
    assert models.json()[0]["provider_name"] == f"Private chat · @editor · {root}"
    assert (await client.delete(path + "/key", headers=owner.headers)).status_code == 404
    assert (
        await client.put(path + "/key", headers=editor.headers, json={"api_key": "test-key-B"})
    ).status_code == 204

    folder = tmp_path / "pipelines"
    pipeline_file(folder, [PLAN_STEP])
    settings.pipelines_dir = str(folder)
    worker = Executor(session_factory, settings, FileLogStore(tmp_path / "logs"), {})
    try:
        await worker.start()
        pipeline_id = await db.scalar(
            select(Pipeline.id).where(Pipeline.name == "creative_writing")
        )
        body = dict(
            title="Test", input="Test", pipeline_id=pipeline_id, provider_id=pid, model_id=mid
        )
        denied = await client.post(
            f"{API}/workspaces/{other}/tasks", headers=owner.headers, json=body
        )
        assert denied.status_code == 404

        async def submit():
            created = await client.post(
                f"{API}/workspaces/{ws}/tasks", headers=owner.headers, json=body
            )
            tid = created.json()["id"]
            detail = (await client.get(f"{API}/tasks/{tid}", headers=owner.headers)).json()
            assert detail["provider_id"] == pid and detail["model_name"] == "test/chat"
            assert detail["provider_name"] == models.json()[0]["provider_name"]
            assert (
                await client.post(f"{API}/tasks/{tid}/queue", headers=owner.headers)
            ).status_code == 200
            return tid

        await start_workers(worker, 1)

        async def execute(tid):
            from autolab.control.executor import claim_next_task
            from autolab.db.models import Model

            async with session_factory() as session:
                assert await claim_next_task(session) == tid
                task = await session.get(Task, tid)
                model_row = await session.get(Model, mid)
            lease = worker.registry.reserve("default", tid, model_row, provider.adapter)
            lease.started_at = task.started_at
            try:
                await worker.runner.run(tid, lease)
            finally:
                worker.registry.release(lease)

        tid = await submit()
        await execute(tid)
        assert (await db.get(Task, tid)).status == TaskStatus.IN_REVIEW
        if endpoint == "NVIDIA":
            assert len(attempts) == 2 and attempts[1] - attempts[0] >= 0.99
        assert len(calls) == 1 and str(calls[0].url) == root + "/chat/completions"
        assert calls[0].headers["Authorization"] == "Bearer test-key-B"
        call_id = await db.scalar(select(LlmCall.id).where(LlmCall.task_id == tid))
        assert "test-key" not in str(await worker.log_store.get(call_id))
        tid = await submit()
        assert (await client.delete(grant, headers=editor.headers)).status_code == 204
        hidden = (await client.get(f"{API}/tasks/{tid}", headers=owner.headers)).json()
        assert hidden["provider_name"] is None and hidden["model_name"] is None
        await execute(tid)
        assert (await db.get(Task, tid)).status == TaskStatus.FAILED
        assert len(calls) == 1
        assert (await client.delete(path + "/key", headers=editor.headers)).status_code == 204
        assert not secrets
        assert (await client.put(grant, headers=editor.headers)).status_code == 409
    finally:
        await worker.http.aclose()


async def test_no_key_echo_or_unapproved_host(client, make_user, settings, db):
    owner = await make_user("owner")
    settings.gateway_token_file = None
    for extra, code in [
        ({"base_url": "https://other.test"}, 422),
        ({"endpoint": "https://other.test"}, 422),
        ({}, 503),
    ]:
        response = await client.post(
            G,
            headers=owner.headers,
            json={"endpoint": "NVIDIA", "name": "Secret", "api_key": "do-not-return", **extra},
        )
        assert response.status_code == code and "do-not-return" not in response.text
    await db.rollback()
    assert await db.scalar(select(AccountGateway).limit(1)) is None
