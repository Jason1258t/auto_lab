"""Operations use the same private bus and scheduler as production."""

from contextlib import asynccontextmanager
from datetime import UTC, datetime

import pytest

from autolab.api.routers import operations
from autolab.config import GatewayLimit
from autolab.control.operations import Monitor
from autolab.control.placement import compare
from autolab.control.remote import Peer
from autolab.control.scheduler import Registry
from autolab.db.models import AccountGateway, Model, ModelProvider, Task, Workspace
from autolab.db.models.enums import TaskStatus
from autolab.services.admins import grant_admin
from autolab.wire import Registration
from tests.test_control import registration

URL = "/api/v1/admin/operations"
NODE = "/api/v1/admin/workers/default/alpha"


@pytest.fixture
async def admin(db, make_user):
    user = await make_user("operator")
    await grant_admin(db, user.id, granted_by="test")
    return user.headers


def peers(registry):
    for name, cpu in [("alpha", 10), ("bravo", 20)]:
        peer = Peer(Registration.model_validate(registration(name, cpu=cpu)), None)
        registry.peers[name] = peer


@pytest.fixture
async def monitor(broker, session_factory, settings, monkeypatch):
    @asynccontextmanager
    async def isolated(_):
        yield broker

    monkeypatch.setattr(operations, "connect", isolated)
    settings.gateway_limits = {1: GatewayLimit(concurrent=1, rpm=2)}
    registry = Registry(settings)
    control = Monitor(registry, session_factory, broker)
    sub = await broker.client.subscribe(broker.operations, cb=control.handle)
    await broker.client.flush()
    yield control
    await sub.unsubscribe()


async def test_admin_only(client, make_user):
    user = await make_user("member")
    for headers, expected in [({}, 401), (user.headers, 403)]:
        assert (await client.get(URL, headers=headers)).status_code == expected
        r = await client.put(NODE, headers=headers, json={"paused": True})
        assert r.status_code == expected


async def test_no_control_reports_outage(client, admin, broker, monkeypatch):
    @asynccontextmanager
    async def isolated(_):
        yield broker

    monkeypatch.setattr(operations, "connect", isolated)
    result = await client.get(URL, headers=admin)
    assert result.status_code == 503
    assert result.json()["error"]["code"] == "control_unavailable"


async def test_admission_changes_survive_restart(client, admin, monitor, settings, db):
    registry = monitor.registry
    peers(registry)
    model = Model(provider_id=1)
    first = registry.reserve("default", 123, model, "ollama")
    assert first.peer.id == "alpha"
    client.headers.update(admin)
    assert (await client.get(URL + "?limit=26")).status_code == 422
    assert (await client.put(NODE + "x", json={"paused": True})).status_code == 404
    for _ in range(2):
        response = await client.put(NODE, json={"paused": True})
        assert response.json() == {"paused": True}
    assert registry.active["alpha"] is first
    registry.release(first)
    assert registry.reserve("default", 124, model, "ollama").peer.id == "bravo"
    restored = Registry(settings)
    await restored.restore(db)
    (offline,) = restored.readings()
    assert offline.paused and not offline.live and offline.stats is None
    peers(restored)
    assert [peer.id for peer in restored.available("default")] == ["bravo"]
    monitor.registry = restored
    restored.changed.clear()
    assert (await client.put(NODE, json={"paused": False})).is_success
    assert restored.changed.is_set()
    assert restored.reserve("default", 125, model, "ollama").peer.id == "alpha"


async def test_queue_and_recorded_explanation(monitor, client, admin, db, catalog, broker):
    workspace = Workspace(name="private-lab")
    db.add(workspace)
    await db.flush()
    task = Task(
        workspace_id=workspace.id,
        pipeline_version_id=catalog.version_id,
        model_id=catalog.model_id,
        title="private-title",
        input="private-prompt",
        status=TaskStatus.QUEUED,
    )
    db.add(task)
    provider = await db.get(ModelProvider, 1)
    provider.name = "private-name"
    provider.secret_id = "private-secret"
    provider.base_url = "https://private-url.example"
    db.add(AccountGateway(provider_id=1, name="private-gateway"))
    await db.commit()
    registry = monitor.registry

    async def read(**query):
        response = await client.get(URL, headers=admin, params=query)
        assert response.is_success, response.text
        assert response.headers["cache-control"] == "no-store"
        assert "private-" not in response.text and "token" not in response.text
        return response.json()

    from autolab.dispatch import Dispatcher

    observer = Dispatcher()
    observer.broker = broker
    assert await observer.wait_reason(task.id) == "no_workers"
    missing = (await read())["tasks"][0]
    assert missing["delivery"] == "missing"
    assert missing["placement"]["blocker"] == "no_workers"
    await broker.enqueue("default", task.id, None)
    peers(registry)
    report = await read(task_id=task.id)
    assert report["pools"][0]["queued"] == report["pools"][0]["pending"] == 1
    assert report["tasks"][0]["delivery"] == "pending"
    assert report["tasks"][0]["worker_id"] is None
    assert not registry.active and not registry.windows[1].starts
    assert (await read(task_id=task.id + 1))["total"] == 0
    assert (await read(offset=1))["tasks"] == []
    assert (await read(offset=1, task_id=task.id))["total"] == 1
    registry.windows[1].defer(30)
    report = await read()
    assert report["tasks"][0]["placement"]["blocker"] == "rate_limited"
    gateway = next(g for g in report["gateways"] if g["provider_id"] == 1)
    assert gateway["name"] is None and gateway["retry_seconds"] > 0
    registry.windows[1].blocked_until = 0
    model = await db.get(Model, task.model_id)
    lease = registry.reserve("default", task.id, model, "ollama", keyed=True)
    task.status = TaskStatus.RUNNING
    task.started_at = lease.started_at = datetime.now(UTC)
    await db.commit()
    registry.record(lease, task.model_id)
    lease.peer.stats.cpu_percent = 99
    lease.waiting_for_quota = True
    report = await read()
    running = report["tasks"][0]
    assert running["worker_id"] == "alpha" and running["waiting_for_quota"]
    assert report["workers"][0]["stats"]["cpu_percent"] == 99
    assert running["placement"]["criterion"] == "cpu"
    assert running["placement"]["candidates"][0]["cpu_percent"] == 10
    registry.release(lease)
    assert (await read())["tasks"][0]["state"] == "untracked"
    recent = (await read(recent=True))["tasks"][0]
    assert recent["state"] == "recent" and recent["placement"] == running["placement"]


def test_rejections_do_not_change_capacity(settings):
    settings.worker_provider_ids = {1}
    settings.gateway_limits = {1: GatewayLimit(concurrent=1, rpm=1)}
    registry = Registry(settings)
    peers(registry)
    model = Model(provider_id=1, name="local", ram_mb=2000, vram_mb=2500)

    def explain():
        return compare(registry, "default", model, "openai_compatible", keyed=False)

    registry.peers["alpha"].stats.ram_mb = 500
    registry.peers["bravo"].stats.vram_mb = None
    assert explain().blocker == "no_match"
    assert [c.reason for c in explain().candidates] == ["ram", "unknown_vram"]
    registry.peers["alpha"].stats.ram_mb = 3000
    first = registry.reserve("default", 5, model, "openai_compatible")
    assert first.placement.criterion == "only"
    assert registry.occupied(1) == 0
    first.calling = True
    assert explain().blocker == "concurrency"
    assert first.window.try_start()
    registry.release(first)
    assert explain().blocker == "rpm"
    assert len(first.window.starts) == 1


def test_ties_and_local_capabilities(settings):
    settings.worker_provider_ids = {1}
    registry = Registry(settings)
    peers(registry)
    a, b = registry.peers.values()
    model = Model(provider_id=1, name="local", vram_mb=10)

    def choose():
        lease = registry.reserve("default", 1, model, "openai_compatible")
        registry.release(lease)
        return lease.peer.id, lease.placement.criterion

    b.stats.cpu_percent = a.stats.cpu_percent
    assert choose() == ("alpha", "identifier")
    assert choose() == ("bravo", "oldest")
    b.stats.ram_mb += 1
    assert choose() == ("bravo", "ram")
    a.stats.vram_mb += 1
    assert choose() == ("alpha", "vram")
    a.providers.clear()
    b.providers[1].api = "ollama"
    report = compare(registry, "default", model, "openai_compatible", keyed=False)
    assert [c.reason for c in report.candidates] == ["provider", "api"]
    model.name = "missing"
    report = compare(registry, "default", model, "ollama", keyed=False)
    assert report.candidates[1].reason == "model"


async def test_workspace_module_catalog(client, make_user, settings, monitor):
    from autolab.config import ModuleSettings
    from tests.test_tasks import add_member, workspace

    owner = await make_user("owner")
    member = await make_user("member")
    ws = await workspace(client, owner)
    url = f"/api/v1/workspaces/{ws}/modules"
    await add_member(client, ws, owner, member)
    settings.mcp_modules = {
        alias: ModuleSettings(
            url="https://private.example/mcp",
            token="private-token",
            tool="papers.search",
            kind="mcp_search",
            workspaces=[allowed],
        )
        for alias, allowed in [("papers", ws), ("private-alias", ws + 1)]
    }
    assert (await client.get(url)).status_code == 401
    assert (await client.get(url, headers=member.headers)).status_code == 403
    response = await client.get(url, headers=owner.headers)
    assert response.headers["cache-control"] == "no-store"
    assert response.json() == {
        "modules": [{"alias": "papers", "tool": "papers.search", "kind": "mcp_search"}]
    }
    resource = {"name": "Search", "kind": "mcp_search", "content": "private-alias"}
    install = f"/api/v1/workspaces/{ws}/resources"
    assert (await client.post(install, headers=owner.headers, json=resource)).status_code == 422
    settings.mcp_modules["private-alias"].public = True
    assert (await client.post(install, headers=owner.headers, json=resource)).status_code == 201
