"""Workspace cloud with isolated DNS, MCP and secret storage."""

import json
from unittest.mock import AsyncMock

import httpx
import pytest
from mcp.server.fastmcp import FastMCP

from autolab.control.cloud import PublicTransport
from autolab.control.modules import task_services
from autolab.db.models import PipelineVersion
from autolab.db.models.tasks import WorkspaceResource
from autolab.gateway_store import GatewayStore
from autolab.services import cloud
from autolab_engine.kinds import StepFailed
from autolab_engine.pipelines import load_pipeline
from autolab_engine.run import Services
from tests.test_format2 import RESEARCH
from tests.test_tasks import API, add_member, new_task, workspace

SERVER = dict(
    name="Papers",
    kind="mcp_search",
    endpoint="https://papers.example/mcp",
    tool="lookup",
    token="fake-bearer",
)


async def test_custom_connection(
    client, make_user, catalog, db, session_factory, settings, monkeypatch
):
    owner = await make_user("owner")
    editor = await make_user("editor")
    ws = await workspace(client, owner)
    await add_member(client, ws, owner, editor, "editor")
    root = f"{API}/workspaces/{ws}"
    url = root + "/cloud/servers"
    monkeypatch.setattr(cloud, "resolve", AsyncMock(return_value=["93.184.216.34"]))
    vault = {}

    async def store(self, method, ref, body=None):
        if method == "POST":
            vault[ref] = body["data"]
        elif method == "GET":
            return vault[ref].copy()
        else:
            del vault[ref]

    monkeypatch.setattr(GatewayStore, "_request", store)
    result = await client.post(url, headers=editor.headers, json=SERVER)
    assert result.status_code == 403
    assert (await client.get(url, headers=editor.headers)).status_code == 403
    for extra in [{"tool": ""}, {"endpoint": "https://user:pass@papers.example/mcp"}]:
        result = await client.post(url, headers=owner.headers, json=SERVER | extra)
        assert result.status_code == 422 and SERVER["token"] not in result.text
    assert not vault
    result = await client.post(url, headers=owner.headers, json=SERVER)
    assert result.status_code == 201, result.text
    rid = result.json()["id"]
    assert len(vault) == 1
    for response in [
        result,
        await client.get(url, headers=owner.headers),
        await client.get(root + "/resources", headers=editor.headers),
    ]:
        assert SERVER["token"] not in response.text and "secret_id" not in response.text
    assert (await client.delete(root, headers=owner.headers)).status_code == 409
    task = await new_task(client, ws, editor, catalog, resource_ids=[rid])
    assert task.status_code == 201
    row = await db.get(WorkspaceResource, rid)
    server = FastMCP("test", stateless_http=True, json_response=True)

    @server.tool()
    def lookup(query: str, limit: int) -> dict[str, list[dict[str, str]]]:
        return {"results": [{"url": "https://example.org", "title": query, "snippet": str(limit)}]}

    app = server.streamable_http_app()
    transport = httpx.ASGITransport(app=app)

    async def local(self, request):
        assert request.headers["authorization"] == "Bearer fake-bearer"
        assert request.url.host == "93.184.216.34"
        assert request.headers["host"] == request.extensions["sni_hostname"] == "papers.example"
        request.headers["host"] = "localhost:8000"
        return await transport.handle_async_request(request)

    monkeypatch.setattr(httpx.AsyncHTTPTransport, "handle_async_request", local)
    svc = await task_services(settings, ws, [row], Services(), sessions=session_factory)
    async with server.session_manager.run():
        assert (await svc.search("sky", 2))[0]["title"] == "sky"
    timing = (await client.get(url, headers=owner.headers)).json()[0]
    assert timing["last_attempt_at"] and timing["last_response_at"] >= timing["last_attempt_at"]
    assert (await client.delete(f"{url}/{rid}", headers=editor.headers)).status_code == 403
    assert (await client.delete(f"{url}/{rid}", headers=owner.headers)).status_code == 204
    assert not vault
    with pytest.raises(StepFailed):
        await svc.search("sky", 2)
    assert (await client.get(root + "/resources", headers=owner.headers)).json() == []
    assert (await new_task(client, ws, editor, catalog, resource_ids=[rid])).status_code == 422
    detail = await client.get(f"{API}/tasks/{task.json()['id']}", headers=owner.headers)
    assert detail.json()["resources"][0]["id"] == rid


async def test_public_transport_checks_address_at_call_time(monkeypatch):
    resolver = AsyncMock(return_value=["93.184.216.34"])
    monkeypatch.setattr(cloud, "resolve", resolver)
    endpoint = httpx.URL(SERVER["endpoint"])
    await cloud.public_address(endpoint)
    resolver.return_value = ["93.184.216.34", "127.0.0.1"]
    async with PublicTransport(endpoint) as transport:
        with pytest.raises(ValueError):
            await transport.handle_async_request(httpx.Request("GET", endpoint))
        with pytest.raises(ValueError):
            await transport.handle_async_request(httpx.Request("GET", "https://other.example"))


async def test_plugin_install_preview_task_and_execution(client, make_user, db, catalog, settings):
    owner, editor = await make_user("author"), await make_user("editor")
    ws = await workspace(client, owner)
    await add_member(client, ws, owner, editor, "editor")
    root = f"{API}/workspaces/{ws}"
    manifest = dict(
        version=1, operation="unique_lines", input="research.survey_terms", max_chars=64
    )

    async def install(user, **change):
        return await client.post(
            root + "/resources",
            json={"name": "Terms", "kind": "plugin", "content": json.dumps(manifest | change)},
            headers=user.headers,
        )

    assert (await install(editor)).status_code == 403
    for extra in [{"command": "no"}, {"operation": "shell"}, {"max_chars": 8001}, {"version": 2}]:
        assert (await install(owner, **extra)).status_code == 422
    response = await install(owner)
    assert response.status_code == 201
    rid = response.json()["id"]
    assert (await new_task(client, ws, editor, catalog, resource_ids=[rid])).status_code == 422
    version = await db.get(PipelineVersion, catalog.version_id)
    from autolab_engine.pipelines import file_hash

    version.file_hash = file_hash(RESEARCH)
    version.file_path = str(RESEARCH)
    await db.commit()
    url = f"{root}/pipelines/{catalog.pipeline_id}/inputs"
    preview = (await client.get(url, headers=editor.headers)).json()
    assert [i["name"] for i in preview["inputs"] if rid in i["choices"]] == [manifest["input"]]
    assert (await new_task(client, ws, editor, catalog, resource_ids=[rid])).status_code == 201
    row = await db.get(WorkspaceResource, rid)
    pipeline = load_pipeline(RESEARCH)
    svc = await task_services(
        settings, ws, [row], Services(), pipeline, task_input="red\nred\nblue"
    )
    assert svc.bindings.context == {"terms": "red\nblue"}
    for step in pipeline.steps:
        text, _ = await svc.bindings.resolve(pipeline, step)
        assert ("blue" in text) == ("terms" in step.context)


async def test_hosted_plugin_busy_then_snapshot(monkeypatch, settings, tmp_path):
    from autolab.containers import CloudBusy, HostedTool
    from autolab.control.modules import ResourceFailure, plugin_context

    row = WorkspaceResource(
        id=13,
        name="test",
        kind="plugin",
        content=json.dumps(dict(version=2, input="test", max_chars=200)),
    )
    invoke = AsyncMock(side_effect=[CloudBusy(), {"text": "Saved context"}])
    monkeypatch.setattr(HostedTool, "invoke", invoke)

    async def run():
        return await plugin_context(settings, 1, row, "example", tmp_path / "saved.json")

    assert await run() == await run() == "Saved context"
    assert invoke.await_count == 2
    from autolab.containers import CloudError

    monkeypatch.setattr(HostedTool, "invoke", AsyncMock(side_effect=CloudError()))
    with pytest.raises(ResourceFailure) as error:
        await plugin_context(settings, 1, row, "sample", None)
    assert error.value.code == "plugin_failed" and error.value.resource_id == 13


async def test_plain_text_with_heading_plugin_stays_editable(client, make_user, db, catalog):
    from autolab_engine.pipelines import file_hash

    owner = await make_user("owner")
    ws = await workspace(client, owner)
    version = await db.get(PipelineVersion, catalog.version_id)
    version.file_hash = file_hash(RESEARCH)
    version.file_path = str(RESEARCH)
    await db.commit()
    plugin = await client.post(
        f"{API}/workspaces/{ws}/resources",
        headers=owner.headers,
        json={
            "name": "Headings",
            "kind": "plugin",
            "content": json.dumps(
                dict(version=1, operation="headings", input="research.survey_terms", max_chars=64)
            ),
        },
    )
    draft = await new_task(client, ws, owner, catalog, resource_ids=[plugin.json()["id"]])
    path = f"{API}/tasks/{draft.json()['id']}"
    detail = (await client.get(path, headers=owner.headers)).json()
    assert detail["blocked_actions"]["queue"] == "plugin_input"
    inputs = f"{API}/workspaces/{ws}/pipelines/{catalog.pipeline_id}/inputs"
    params = {"draft_id": detail["id"], "pipeline_version_id": catalog.version_id}
    assert (await client.get(inputs, headers=owner.headers, params=params)).status_code == 200
    invalid = await client.patch(
        path,
        headers=owner.headers,
        json={"title": "Invalid change", "resource_ids": [plugin.json()["id"]] * 2},
    )
    assert invalid.status_code == 422
    unchanged = (await client.get(path, headers=owner.headers)).json()
    assert unchanged["title"] == detail["title"] and unchanged["resources"] == detail["resources"]

    async def attach(ids):
        return await client.patch(path, headers=owner.headers, json={"resource_ids": ids})

    assert (await attach([])).status_code == 200
    assert (await client.get(path, headers=owner.headers)).json()["resources"] == []
    assert (await attach([plugin.json()["id"]])).status_code == 200
    error = await client.post(path + "/queue", headers=owner.headers)
    assert error.status_code == 422 and error.json()["error"]["code"] == "plugin_input"
    assert (
        await client.patch(path, headers=owner.headers, json={"input": "# Rainfall"})
    ).status_code == 200
    assert (await client.post(path + "/queue", headers=owner.headers)).status_code == 200
    assert (await attach([])).status_code == 409
    assert (await client.get(inputs, headers=owner.headers, params=params)).status_code == 409
    assert (await client.get(path, headers=owner.headers)).json()["queued_at"]


async def test_storage_setup_discloses_only_configuration(client, make_user, settings, tmp_path):
    user = await make_user("owner")
    path = f"{API}/gateways/storage"
    settings.gateway_token_file = str(tmp_path / "store")
    settings.gateway_store_url = "https://vault.example"
    assert (await client.get(path, headers=user.headers)).json()["configured"] is False
    (tmp_path / "store").write_text("private-token")
    result = await client.get(path, headers=user.headers)
    assert result.json() == {"configured": True, "secure_origin": True}
