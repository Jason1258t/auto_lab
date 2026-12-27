"""Owner API, dispatch isolation and opt-in real Docker smoke test."""

import asyncio
import json
import os
import tempfile
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock
from uuid import uuid4

import pytest

from autolab import containers
from autolab.cloud_host import Host, HostConfig
from autolab.control.modules import task_services
from autolab.db.models.tasks import WorkspaceResource
from autolab.sandbox import Sandbox, Spec, docker, inspect_image
from autolab_engine.kinds import StepFailed
from autolab_engine.pipelines import load_pipeline
from autolab_engine.run import Services
from tests.test_format2 import RESEARCH
from tests.test_tasks import API, add_member, workspace

IMAGE = "sha256:" + "1" * 64
PLUGIN = dict(
    name="Terms",
    kind="plugin",
    image_id=IMAGE,
    source="def run(text): return text.upper()",
    manifest={"version": 2, "input": "research.survey_terms", "max_chars": 80},
)
CATALOG = containers.Status(
    images=[containers.Image(name="Python", kind="python", image_id=IMAGE)], states={}
)


async def test_container_access_and_archive(client, make_user, monkeypatch, settings):
    owner, editor = await make_user("owner"), await make_user("editor")
    ws = await workspace(client, owner)
    await add_member(client, ws, owner, editor, "editor")
    root = f"{API}/workspaces/{ws}"
    url = root + "/cloud/containers"
    settings.cloud_socket = None
    assert (await client.get(url, headers=editor.headers)).status_code == 403
    assert (await client.post(url, headers=editor.headers, json=PLUGIN)).status_code == 403
    assert (await client.post(url, headers=owner.headers, json=PLUGIN)).status_code == 503
    status = AsyncMock(return_value=CATALOG)
    monkeypatch.setattr(containers, "status", status)
    for extra in [
        {"image_id": "untrusted:latest"},
        {"source": None},
        {"tool": "other"},
        {"manifest": None},
        {"mount": "/tmp"},
        {"source": "a" * 65537},
        {"image_id": "sha256:" + "0" * 64},
    ]:
        r = await client.post(url, headers=owner.headers, json=PLUGIN | extra)
        assert r.status_code == 422 and PLUGIN["source"] not in r.text
    r = await client.post(url, headers=owner.headers, json=PLUGIN)
    assert r.status_code == 201 and PLUGIN["source"] not in r.text
    rid = r.json()["id"]
    path = f"{url}/{rid}"
    assert PLUGIN["source"] not in (await client.get(url, headers=owner.headers)).text
    assert (await client.get(path + "/source", headers=owner.headers)).json() == PLUGIN["source"]
    assert (await client.get(path + "/source", headers=editor.headers)).status_code == 403
    switch = {"enabled": True}
    assert (await client.get(root + "/resources", headers=editor.headers)).json() == []
    assert (await client.post(path + "/test", headers=owner.headers, json={})).status_code == 409
    assert (await client.put(path, headers=editor.headers, json=switch)).status_code == 403
    other = await workspace(client, owner)
    wrong = f"{API}/workspaces/{other}/cloud/containers/{rid}"
    assert (await client.put(wrong, headers=owner.headers, json=switch)).status_code == 404
    assert (await client.put(path, headers=owner.headers, json=switch)).status_code == 204
    assert (await client.get(root + "/resources", headers=editor.headers)).json() == []
    status.return_value = CATALOG.model_copy(update={"states": {rid: (1, "ready")}})
    active = await client.get(root + "/resources", headers=editor.headers)
    assert active.json()[0]["id"] == rid and PLUGIN["source"] not in active.text
    remove = f"{root}/resources/{rid}"
    assert (await client.delete(remove, headers=owner.headers)).status_code == 409
    assert (await client.post(path + "/test", headers=editor.headers, json={})).status_code == 403
    status.return_value = None
    assert (
        await client.put(path, headers=owner.headers, json={"enabled": False})
    ).status_code == 204
    status.return_value = CATALOG
    await client.put(path, headers=owner.headers, json=switch)
    await client.post(root + "/make-public", headers=owner.headers)
    assert (await client.post(root + "/archive", headers=owner.headers)).status_code == 200
    assert (await client.post(root + "/take", headers=editor.headers)).status_code == 200
    assert (await client.get(url, headers=editor.headers)).json()["deployments"] == []
    assert (await client.get(root + "/resources", headers=editor.headers)).json() == []
    assert (await client.put(path, headers=editor.headers, json=switch)).status_code == 404
    assert (await client.delete(remove, headers=editor.headers)).status_code == 204


async def test_control_passes_only_bound_arguments(monkeypatch, settings):
    calls = []

    async def invoke(self, arguments):
        calls.append((self.workspace_id, self.resource_id, arguments))
        return {"text": "ABC"} if self.resource_id == 7 else {"results": []}

    monkeypatch.setattr(containers.HostedTool, "invoke", invoke)
    resources = [
        WorkspaceResource(id=7, kind="plugin", content=json.dumps(PLUGIN["manifest"])),
        WorkspaceResource(id=8, kind="mcp_search", content="!find"),
    ]
    svc = await task_services(
        settings, 9, resources, Services(), load_pipeline(RESEARCH), task_input="abc"
    )
    assert svc.bindings.context == {"terms": "ABC"}
    assert await svc.bindings.searches["search"]("sky", 2) == []
    assert calls == [(9, 7, {"text": "abc"}), (9, 8, {"query": "sky", "limit": 2})]
    monkeypatch.setattr(
        containers.HostedTool, "invoke", AsyncMock(side_effect=containers.CloudError)
    )
    with pytest.raises(StepFailed):
        await task_services(settings, 9, resources, Services(), load_pipeline(RESEARCH))
    with pytest.raises(StepFailed):
        await svc.bindings.searches["search"]("sky", 2)


def test_contract_limits():
    spec = Spec(1, 2, 1, IMAGE, "plugin", json.dumps(PLUGIN["manifest"]), None)
    for args in [{}, {"text": "a", "secret": "b"}, {"text": 1}]:
        with pytest.raises(ValueError):
            spec.check_arguments(args)
    for text in ["", "a" * 81, "null\0", 2]:
        with pytest.raises(ValueError):
            spec.result({"text": text})
    with pytest.raises(ValueError):
        containers.frame({"text": "x" * containers.MAX_FRAME})


@pytest.mark.skipif(not os.getenv("TEST_CLOUD_PYTHON"), reason="See docs/CLOUD.md for local images")
async def test_docker_lifecycle(client, make_user, settings, session_factory, db, test_url):
    python = os.environ["TEST_CLOUD_PYTHON"]
    prepared = os.environ["TEST_CLOUD_PLUGIN"]
    owner = await make_user("alice")
    ws, other = await workspace(client, owner), await workspace(client, owner)
    with tempfile.TemporaryDirectory(dir="/tmp") as directory:
        settings.cloud_socket = str(Path(directory) / "host.sock")
        host = Host(
            HostConfig(
                cloud_socket=settings.cloud_socket,
                cloud_instance="test-" + uuid4().hex,
                cloud_database_url=test_url,
                cloud_images=[
                    dict(kind="python", name="Python", image_id=python, workspaces=None),
                    dict(kind="plugin", name="Upper", image_id=prepared, workspaces=[ws]),
                ],
            )
        )
        for item in host.config.cloud_images:
            await inspect_image(item.image_id)
        # See uncommitted fixture rows through the same PostgreSQL transaction.
        await host.engine.dispose()
        host.engine = SimpleNamespace(connect=session_factory)
        url = f"{API}/workspaces/{ws}/cloud/containers"

        async def install(body):
            response = await client.post(url, headers=owner.headers, json=body)
            assert response.status_code == 201, response.text
            rid = response.json()["id"]
            r = await client.put(f"{url}/{rid}", headers=owner.headers, json={"enabled": True})
            assert r.status_code == 204
            return rid

        async with await asyncio.start_unix_server(host.handle, settings.cloud_socket):
            try:
                assert len((await containers.status(settings, other)).images) == 1
                rid = await install(
                    dict(
                        name="Docs",
                        kind="mcp_context",
                        image_id=python,
                        tool="read",
                        source='def run(): return {"text": "sample"}',
                    )
                )
                upper = await install(PLUGIN | dict(image_id=prepared, source=None))
                probe = await install(
                    PLUGIN
                    | dict(
                        name="Probe",
                        image_id=python,
                        source="""
import os
def run(text):
    assert os.getuid() == 65532 and not os.path.exists('/var/run/docker.sock')
    assert 'DATABASE_URL' not in os.environ and not os.path.exists('/tmp/used')
    open('/tmp/used', 'w').close()
    return text[::-1]
""",
                    )
                )
                await host.reconcile()
                async with asyncio.timeout(14):
                    while host.states[rid][1] == "starting":
                        await asyncio.sleep(0.1)
                assert host.states[rid][1] == "running"
                name = host.servers[rid][0].name
                info = json.loads(await docker("inspect", name))[0]
                policy = info["HostConfig"]
                assert not info["Mounts"] and policy["NetworkMode"] == "none"
                assert policy["ReadonlyRootfs"] and policy["CapDrop"] == ["ALL"]
                assert policy["Memory"] == 128 * 1024**2 and policy["PidsLimit"] == 32
                with pytest.raises(containers.CloudError):
                    await containers.HostedTool(settings, other, rid).invoke({})
                for i, sample, expected in [
                    (rid, "", "sample"),
                    (upper, "abc", "ABC"),
                    (probe, "abc", "cba"),
                    (probe, "xyz", "zyx"),
                ]:
                    r = await client.post(
                        f"{url}/{i}/test", headers=owner.headers, json={"text": sample}
                    )
                    assert r.json() == {"text": expected}
                rows = [await db.get(WorkspaceResource, upper)]
                svc = await task_services(
                    settings, ws, rows, Services(), load_pipeline(RESEARCH), task_input="task"
                )
                assert svc.bindings.context == {"terms": "TASK"}
                await client.put(f"{url}/{rid}", headers=owner.headers, json={"enabled": False})
                with pytest.raises(containers.CloudError):
                    await containers.HostedTool(settings, ws, rid).invoke({})
                await host.reconcile()
                assert rid not in host.servers
                assert not await docker("ps", "-aq", "--filter", "label=" + host.label)
            finally:
                for resource_id in list(host.servers):
                    await host.stop(resource_id)
                await host.sweep()


@pytest.mark.skipif(not os.getenv("TEST_CLOUD_FASTMCP"), reason="See docs/CLOUD.md for FastMCP")
async def test_prepared_fastmcp():
    """The actual SDK must work with our stdio handshake and production limits."""
    image = os.environ["TEST_CLOUD_FASTMCP"]
    spec = Spec(8, 3, 1, image, "mcp_context", "!notes", None)
    await inspect_image(image)
    box = Sandbox(spec, "org.autolab.cloud=test-" + uuid4().hex, None)
    try:
        async with asyncio.timeout(10):
            await box.initialize()
        info = json.loads(await docker("inspect", box.name))[0]
        assert info["Config"]["User"] == "65532:65532"
        assert not info["Mounts"] and info["HostConfig"]["NetworkMode"] == "none"
        assert info["HostConfig"]["Memory"] == 128 * 1024**2
        for _ in range(2):
            async with asyncio.timeout(10):
                assert await box.call({}) == {"text": "From prepared FastMCP"}
    finally:
        await box.close()
    assert not await docker("ps", "-aq", "--filter", "label=" + box.label)
