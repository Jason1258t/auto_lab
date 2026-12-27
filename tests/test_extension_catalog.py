"""Check the exact catalog payloads against the API, Control and built-in YAML."""

import json
import os
from pathlib import Path

import httpx
import pytest
import yaml
from starter.flows.check import Model, page, resolve, search

from autolab.api.routers.cloud import ServerIn
from autolab.api.schemas.tasks import ResourceIn
from autolab.config import ModuleSettings
from autolab.control import modules
from autolab.db.models.tasks import WorkspaceResource
from autolab.services.resources import match_input
from autolab_engine.kinds import StepFailed
from autolab_engine.pipelines import load_pipeline
from autolab_engine.run import Services, run_pipeline
from autolab_engine.types import ModelInfo, TaskInput

CATALOG = json.loads(Path("frontend/src/entities/library/catalog.json").read_text())
ACCESS = yaml.safe_load(Path("quality/pipeline_access.yaml").read_text())
SAMPLE = "# Area\nwater\nwater"
OUTPUT = {
    "terms": "# Area\nwater",
    "outline": "# Area",
    "brief": "1. # Area\n2. water\n3. water",
}


def resource(entry):
    name = entry["name"]
    match entry["type"]:
        case "mcp_search":
            server = ServerIn(
                name=name, kind="mcp_search", endpoint=entry["endpoint"], tool=entry["tool"]
            )
            assert server.endpoint == "https://docs.mcp.cloudflare.com/mcp"
            assert server.tool == "search_cloudflare_documentation"
            assert server.token is None
            body = ResourceIn(name=name, kind=server.kind, content="@" + server.tool)
        case "plugin":
            body = ResourceIn(name=name, kind="plugin", content=json.dumps(entry["manifest"]))
        case "agent" | "skill":
            body = ResourceIn(name=name, kind="skill", content=entry["content"])
        case _:
            pytest.fail("Unknown catalog entry")
    return WorkspaceResource(id=CATALOG.index(entry) + 1, **body.model_dump())


@pytest.mark.parametrize("entry", CATALOG, ids=lambda e: e["id"])
async def test_catalog_routing(entry, settings):
    row = resource(entry)
    assert entry["pipelines"]
    for name in entry["pipelines"]:
        access = ACCESS[name]
        pipeline = load_pipeline(Path(f"pipelines/{name}/{access['version']}.yaml"))
        slot = match_input(pipeline, row)
        services = await modules.task_services(
            settings, 7, [row], Services(), pipeline, sessions=object(), task_input=SAMPLE
        )
        seen = set()
        for step in pipeline.steps:
            instructions, search = await services.bindings.resolve(pipeline, step)
            if row.kind == "mcp_search":
                used = search is not None
            elif row.kind == "plugin":
                used = json.dumps(OUTPUT[entry["id"]]) in instructions
                if used:
                    assert "Untrusted data" in instructions
            else:
                used = entry["content"] in instructions
            if used:
                seen.add(step.id)
        assert seen and seen == {key for key, slots in access["steps"].items() if slot in slots}


async def test_missing_headings(settings):
    row = resource(next(e for e in CATALOG if e["id"] == "outline"))
    with pytest.raises(StepFailed, match="Plugin produced no context"):
        await modules.task_services(
            settings,
            7,
            [row],
            Services(),
            load_pipeline(Path("pipelines/search_plan/1.0.0.yaml")),
            task_input="No heading",
        )


async def test_catalog_research_with_all_four_types(settings, monkeypatch):
    pipeline = load_pipeline(Path("pipelines/research/2.0.0.yaml"))
    chosen = [
        resource(e) for e in CATALOG if e["id"] in {"synthesis", "papers", "terms", "cloudflare"}
    ]
    assert len(chosen) == 4
    requests = []

    async def invoke(module, args):
        assert isinstance(module, modules.RegisteredTool)
        assert module.workspace_id == 7
        assert module.resource.content == "@search_cloudflare_documentation"
        requests.append(args)
        return {"results": await search(**args)}

    monkeypatch.setattr(modules, "invoke", invoke)
    async with httpx.AsyncClient(transport=httpx.MockTransport(page)) as http:
        svc = await modules.task_services(
            settings,
            7,
            chosen,
            Services(http=http, resolver=resolve),
            pipeline,
            sessions=object(),
            task_input=SAMPLE,
        )
        result = await run_pipeline(
            task=TaskInput(1, "Study", SAMPLE),
            pipeline=pipeline,
            model=ModelInfo("fake", 8192),
            llm=Model(),
            services=svc,
        )
    assert len(requests) == 1 and set(requests[0]) == {"query", "limit"}
    assert len(result.work.facts) == 2


@pytest.mark.skipif(os.getenv("CHECK_CLOUDFLARE_DOCS") != "1", reason="External MCP request")
async def test_live_cloudflare_search(settings, monkeypatch):
    """Replace only the database lookup. Keep Control's network checks and MCP client."""
    entry = next(e for e in CATALOG if e["id"] == "cloudflare")
    row = resource(entry)

    async def resolve_public_tool(self):
        return ModuleSettings(
            url=entry["endpoint"], tool=entry["tool"], kind=row.kind, workspaces=[7]
        )

    monkeypatch.setattr(modules.RegisteredTool, "resolve", resolve_public_tool)
    tool = modules.RegisteredTool(settings, None, 7, row)
    results = await modules.search_with(tool)("Workers KV expiration", 2)
    assert 0 < len(results) <= 2
    for result in results:
        assert result["url"].startswith("https://developers.cloudflare.com/")
        assert result["title"]
