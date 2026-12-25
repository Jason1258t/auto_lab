"""Exercise the worker with in-memory HTTP and no database."""

import asyncio
import json
from types import SimpleNamespace
from unittest.mock import patch

import httpx
from adapters import ROOT, server

from autolab.api.routers.library import ItemIn
from autolab.config import ModuleSettings
from autolab.db.models.tasks import WorkspaceResource
from autolab.worker.modules import task_services
from autolab_engine.run import Services


async def check():
    items = [ItemIn(**row) for row in json.loads((ROOT / "items.json").read_text())]
    assert sorted(i.kind for i in items) == ["mcp_context", "mcp_search"]
    modules = {}
    resources = []
    for item in items:
        assert item.name.startswith("modules.") and item.version == 1
        alias = item.name.removeprefix("modules.")
        modules[alias] = ModuleSettings(
            url="https://localhost:8000/mcp", kind=item.kind, tool=item.content, workspaces=[7]
        )
        resources.append(WorkspaceResource(kind=item.kind, content=alias))

    transport = httpx.ASGITransport(app=server.streamable_http_app())
    client = httpx.AsyncClient
    settings = SimpleNamespace(mcp_modules=modules)
    with patch.object(httpx, "AsyncClient", lambda **kw: client(transport=transport, **kw)):
        async with server.session_manager.run():
            svc = await task_services(settings, 7, resources, Services())
            brief = json.loads((ROOT / "project.json").read_text())["text"]
            assert 0 < len(brief) <= 8000 and json.dumps(brief) in svc.instructions
            papers = json.loads((ROOT / "literature.json").read_text())
            assert await svc.search("BASIL", 5) == papers
            assert await svc.search("basil", 1) == papers[:1]
            assert await svc.search("water basil", 5) == papers[1:]
            assert await svc.search("rice", 5) == []
            assert await svc.search(" ", 5) == []
    print("Both MCP contracts passed")


if __name__ == "__main__":
    asyncio.run(check())
