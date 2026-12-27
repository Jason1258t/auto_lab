"""Private worker protocol and atomic placement. No provider traffic."""

import asyncio
import json
import os
import subprocess
import sys
from time import monotonic

import pytest
from websockets.asyncio.client import connect
from websockets.asyncio.server import serve
from websockets.exceptions import ConnectionClosed

from autolab.config import GatewayLimit
from autolab.control.remote import Peer
from autolab.control.scheduler import Registry, Window
from autolab.db.models import Model
from autolab.wire import TTL, Registration, Stats
from autolab_engine.gateway import RateLimited


def test_worker_imports_without_storage_or_backend_settings(tmp_path):
    subprocess.run(
        [
            sys.executable,
            "-c",
            """
import sys
from autolab.worker.main import WorkerSettings
assert WorkerSettings().worker_id == 'standalone'
for name in ('sqlalchemy', 'psycopg', 'pymongo', 'autolab.db', 'autolab.config',
             'autolab.gateway_store', 'nats'):
    assert name not in sys.modules, name
""",
        ],
        check=True,
        cwd=tmp_path,
        env={"PATH": os.environ["PATH"], "WORKER_ID": "standalone", "WORKER_TOKEN_FILE": "unused"},
    )


def registration(name, cpu=5, ram=8000, vram=4000):
    return dict(
        version=2,
        worker_id=name,
        pool="default",
        token="x" * 32,
        providers={1: {"api": "openai_compatible", "models": ["local"]}},
        stats=dict(ram_mb=ram, vram_mb=vram, cpu_percent=cpu),
    )


async def test_auth_duplicate_stale_turn_and_telemetry(settings, tmp_path):
    settings.worker_tokens_dir = str(tmp_path)
    (tmp_path / "default").mkdir()
    (tmp_path / "default/a").write_text("x" * 32)
    registry = Registry(settings)
    hello = registration("a")
    async with serve(registry.register, "127.0.0.1", 0) as server:
        url = f"ws://127.0.0.1:{server.sockets[0].getsockname()[1]}"

        async def rejected(data):
            async with connect(url, proxy=None) as conn:
                await conn.send(json.dumps(data))
                with pytest.raises(ConnectionClosed):
                    await conn.recv()
                assert conn.close_code == 1008

        await rejected(hello | {"token": "y" * 32})
        await rejected(hello | {"pool": "private"})
        await rejected(hello | {"worker_id": "../a"})
        async with connect(url, proxy=None) as conn:
            await conn.send(json.dumps(hello))
            assert await conn.recv() == "registered"
            await rejected(hello)
            assert "token" not in json.dumps(registry.snapshot())
            await conn.send(json.dumps({"stats": registration("a", cpu=72)["stats"]}))
            async with asyncio.timeout(1):
                while registry.snapshot()["workers"][0]["cpu_percent"] != 72:
                    await asyncio.sleep(0.01)
            await conn.send(json.dumps({"turn": "old", "kind": "done", "body": {}}))
            await asyncio.wait_for(conn.wait_closed(), 1)
        assert not registry.peers


def test_capacity_telemetry_and_shared_gateway(settings):
    settings.pool_limits = {"default": 2}
    settings.worker_provider_ids = {1}
    settings.gateway_limits = {1: GatewayLimit(concurrent=1, rpm=1)}
    registry = Registry(settings)
    for node in [
        registration("busy", cpu=95),
        registration("best"),
        registration("low", cpu=0, ram=100),
        registration("unknown", cpu=0, vram=None),
        registration("stale", cpu=0),
    ]:
        peer = Peer(Registration.model_validate(node), None)
        registry.peers[peer.id] = peer
    registry.peers["stale"].seen -= TTL
    model = Model(provider_id=1, ram_mb=2000, vram_mb=3000, name="local")
    cloud = Model(provider_id=2, ram_mb=99999, name="cloud")

    def reserve(task, m=model):
        return registry.reserve("default", task, m, "openai_compatible" if m == model else "ollama")

    model.name = "missing"
    assert not reserve(1)
    model.name = "local"
    first = reserve(1)
    assert first.peer.id == "best"
    assert registry.occupied(1) == 0
    first.calling = True
    assert not reserve(2)
    assert first.window.try_start() and not first.window.try_start()
    second = reserve(3, cloud)
    assert second and second.peer is not first.peer
    assert not reserve(4, cloud)
    assert registry.snapshot()["gateways"][1]["active"] == 1
    registry.release(first)
    assert not reserve(5)
    first.window.starts[0] = monotonic() - 61
    first.peer.stats = Stats(cpu_percent=99, ram_mb=100, vram_mb=100)
    third = reserve(6)
    assert third.peer.id == "busy"
    registry.release(first)
    assert registry.active["busy"] is third


def test_retry_after_blocks_only_affected_gateway():
    window = Window()
    window.defer(RateLimited("10").retry_after)
    assert 8 < window.delay() <= 10
    assert not window.try_start() and Window().try_start()
    assert RateLimited("bad header").retry_after == 60


async def test_cancel_wakes_only_affected_rate_wait(settings):
    from types import SimpleNamespace

    registry = Registry(settings)
    registry.peers["a"] = Peer(Registration.model_validate(registration("a")), None)
    lease = registry.reserve("default", 9, Model(provider_id=4), "anthropic")
    lease.window.defer(600)
    await registry.on_cancel(SimpleNamespace(data=b'{"task_id": 8}'))
    assert not lease.wake.is_set()
    await registry.on_cancel(SimpleNamespace(data=b'{"task_id": 9}'))
    await asyncio.wait_for(lease.wait_for_quota(), 1)
    assert not lease.window.try_start()


def test_provider_identity_is_independent_of_api_and_gpu(settings):
    settings.worker_provider_ids = {1, 2}
    registry = Registry(settings)
    registry.peers["cpu"] = Peer(Registration.model_validate(registration("cpu", vram=None)), None)
    model = Model(provider_id=1, name="local", vram_mb=0)
    assert not registry.reserve("default", 1, model, "ollama")
    model.provider_id = 2
    assert not registry.reserve("default", 1, model, "openai_compatible")
    model.provider_id = 1
    lease = registry.reserve("default", 1, model, "openai_compatible")
    assert lease.worker_api == "openai_compatible"
    registry.release(lease)
    model.vram_mb = 8000
    assert not registry.reserve("default", 1, model, "openai_compatible")
    # Keyed requests always use the backend, even if an endpoint is advertised.
    lease = registry.reserve("default", 1, model, "openai_compatible", keyed=True)
    assert lease.worker_api is None
    registry.release(lease)
    # A remote Ollama server does not need worker VRAM or an installed model.
    model.provider_id = 3
    assert registry.reserve("default", 1, model, "ollama").worker_api is None


def test_generic_worker_does_not_probe_gpu(monkeypatch):
    from autolab.worker import telemetry

    monkeypatch.setattr(telemetry, "free_vram", lambda: pytest.fail("unexpected GPU probe"))
    assert telemetry.sample().vram_mb is None


async def test_turn_deadline_and_generation_extension():
    from unittest.mock import AsyncMock

    from autolab.control.remote import TurnTimeout

    peer = Peer(Registration.model_validate(registration("test")), AsyncMock())
    peer.turn_timeout = 0.03

    async def slow():
        await asyncio.sleep(0.06)
        peer.pending.set_result(("generated", {}))

    job = asyncio.create_task(slow())
    assert await peer.exchange("generate", {"timeout_seconds": 2}) == ("generated", {})
    await job
    with pytest.raises(TurnTimeout):
        await peer.exchange("step", {})
    assert peer.closed.is_set() and peer.pending is None


def test_step_dependencies_keep_references_and_deduplication():
    from autolab.control.remote import step_outputs
    from autolab_engine.pipelines import Step

    outputs = {
        "a": {"queries": ["A"]},
        "b": {"results": [{"url": "x", "text": "z" * 1000000}]},
        "c": {"unused": 1},
    }
    step = Step(id="search", kind="search", from_="a.queries", config={"skip_seen": True})
    selected = step_outputs(step, outputs)
    assert selected == {"a": outputs["a"], "b": {"results": [{"url": "x"}]}}
    assert len(json.dumps(selected)) < 100
