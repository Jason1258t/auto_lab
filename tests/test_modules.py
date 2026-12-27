import httpx
import pytest
from mcp.server.fastmcp import FastMCP

from autolab.config import ModuleSettings
from autolab.control.modules import task_services
from autolab.db.models.tasks import WorkspaceResource
from autolab_engine.kinds import StepFailed
from autolab_engine.run import Services


async def test_workspace_module_scope_and_mcp_transport(settings, monkeypatch):
    server = FastMCP("demo", stateless_http=True, json_response=True)

    @server.tool()
    def lookup(query: str, limit: int) -> dict[str, list[dict[str, str]]]:
        return {"results": [{"title": query, "url": "https://example.org", "snippet": str(limit)}]}

    app = server.streamable_http_app()
    original = httpx.AsyncClient

    def local(**kwargs):
        return original(transport=httpx.ASGITransport(app=app), **kwargs)

    monkeypatch.setattr(httpx, "AsyncClient", local)
    settings.mcp_modules = {
        "docs": ModuleSettings(
            url="https://localhost:8000/mcp", tool="lookup", kind="mcp_search", workspaces=[7]
        )
    }
    resource = WorkspaceResource(kind="mcp_search", content="docs")
    with pytest.raises(StepFailed):
        await task_services(settings, 8, [resource], Services())
    async with server.session_manager.run():
        svc = await task_services(settings, 7, [resource], Services())
        assert await svc.search("sky", 2) == [
            {"title": "sky", "url": "https://example.org", "snippet": "2"}
        ]
