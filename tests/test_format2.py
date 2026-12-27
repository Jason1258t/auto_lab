"""Format 2 from workspace selection to real handlers, without external services."""

import json
from pathlib import Path

import httpx
import pytest
import yaml
from starter.flows.check import Model, page, resolve, search

from autolab.config import ModuleSettings
from autolab.control import modules
from autolab.db.models import PipelineVersion
from autolab.db.models.tasks import WorkspaceResource
from autolab_engine.bindings import Bindings
from autolab_engine.kinds import StepFailed
from autolab_engine.pipelines import PipelineError, load_pipeline, parse_pipeline
from autolab_engine.run import Services, run_pipeline
from autolab_engine.types import ModelInfo, TaskInput
from tests.test_tasks import API, add_member, new_task, workspace

RESEARCH = Path("pipelines/research/2.0.0.yaml")


@pytest.mark.parametrize(
    "change",
    [
        {"skills": ["terms"]},
        {"context": ["missing"]},
        {"tools": ["search"]},
        {"skills": ["evidence", "evidence"]},
        {"instructions": [" "]},
    ],
)
def test_bad_access(change):
    data = yaml.safe_load(RESEARCH.read_text())
    data["steps"][3].update(change)
    with pytest.raises(PipelineError):
        parse_pipeline(yaml.safe_dump(data), "bad")


def test_no_implicit_access():
    text = RESEARCH.read_text()
    for bad in (
        text.replace("format: 2", "format: 1"),
        text.replace("id: plan", "id: plan\n    context: [terms]"),
        text.replace("fallback: searxng", "required: false"),
        text.replace("tools: [search]", "tools: []"),
    ):
        with pytest.raises(PipelineError):
            parse_pipeline(bad, "bad")


async def test_required_and_limits():
    pipeline = parse_pipeline(
        RESEARCH.read_text().replace(
            "kind: context,", "kind: context, required: true, max_chars: 4,"
        ),
        "limits",
    )
    for inputs in (
        Bindings(),
        Bindings(context={"terms": "12345"}),
        Bindings(skills={"terms": "x"}),
    ):
        with pytest.raises(StepFailed):
            inputs.validate(pipeline)
    Bindings(context={"terms": "1234"}).validate(pipeline)


def resources(pack):
    items = json.loads(Path(f"starter/{pack}/items.json").read_text())
    return {
        i["name"]: WorkspaceResource(
            id=n, name=i["name"] + " v1", kind=i["kind"], content=i["content"]
        )
        for n, i in enumerate(items, 1)
    }


async def test_research_messages(settings, monkeypatch):
    pipeline = load_pipeline(RESEARCH)
    rows = resources("research")
    chosen = [
        rows[k]
        for k in ("research.quote_check", "research.survey_terms", "research.cited_synthesis")
    ]
    rows["research.survey_terms"].content += " {{ task.input }}"
    settings.mcp_modules = {
        "papers": ModuleSettings(
            url="https://localhost:8000/mcp",
            tool="literature.search",
            kind="mcp_search",
            workspaces=[7],
        )
    }
    chosen.append(
        WorkspaceResource(name="modules.literature v1", kind="mcp_search", content="papers")
    )
    queries = []

    async def invoke(module, args):
        queries.append(args["query"])
        return {"results": await search(**args)}

    monkeypatch.setattr(modules, "invoke", invoke)
    seen = set()

    class Capture(Model):
        async def call(self, *, messages, step_index, **kwargs):
            step = pipeline.steps[step_index].id
            seen.add(step)
            for row, allowed in zip(
                chosen[:3],
                [{"summarize", "verify"}, {"summarize"}, {"synthesize", "write"}],
                strict=True,
            ):
                assert (row.content in messages[-1].content) == (step in allowed)
                assert row.content not in messages[0].content
            return await super().call(messages=messages, **kwargs)

    async with httpx.AsyncClient(transport=httpx.MockTransport(page)) as http:
        svc = await modules.task_services(
            settings, 7, chosen, Services(http=http, resolver=resolve), pipeline
        )
        result = await run_pipeline(
            task=TaskInput(1, "Study", "Compare adult enrollment"),
            pipeline=pipeline,
            model=ModelInfo("fake", 8192),
            llm=Capture(),
            services=svc,
        )
    assert queries == ["adult study enrollment"]
    assert seen == {"plan", "summarize", "verify", "synthesize", "write"}
    assert len(result.work.facts) == 2


async def test_lazy_context_restart(settings, monkeypatch, tmp_path):
    pipeline = load_pipeline(Path("pipelines/python_cli/2.0.0.yaml"))
    settings.mcp_modules = {
        "project": ModuleSettings(
            url="https://localhost:8000/mcp",
            tool="project.read",
            kind="mcp_context",
            workspaces=[7],
        )
    }
    rows = [
        WorkspaceResource(id=42, name="project", kind="mcp_context", content="project"),
        *resources("coding").values(),
    ]
    calls = []

    async def invoke(module, args):
        calls.append(args)
        return {"text": "SECRET_MARKER"}

    monkeypatch.setattr(modules, "invoke", invoke)
    for run in range(2):
        svc = await modules.task_services(settings, 7, rows, Services(), pipeline, tmp_path)
        assert len(calls) == run
        for step in pipeline.steps:
            text, tool = await svc.bindings.resolve(pipeline, step)
            assert tool is None
            assert ("SECRET_MARKER" in text) == (step.id in ("requirements", "review"))
            assert ("Skill test_plan" in text) == (step.id == "test_plan")
    assert calls == [{}]
    with pytest.raises(StepFailed):
        await modules.task_services(settings, 8, rows, Services(), pipeline, tmp_path)


async def test_api_checks_workspace_bindings(client, make_user, catalog, db):
    user = await make_user("author_v2")
    ws = await workspace(client, user)
    version = await db.get(PipelineVersion, catalog.version_id)
    from autolab_engine.pipelines import file_hash

    version.file_hash = file_hash(RESEARCH)
    version.file_path = str(RESEARCH)
    await db.commit()
    ids = []
    for name in ("research.quote_check v1", "research.quote_check v2", "coding.review"):
        response = await client.post(
            f"{API}/workspaces/{ws}/resources",
            headers=user.headers,
            json={"name": name, "kind": "skill", "content": "Check."},
        )
        ids.append(response.json()["id"])
    url = f"{API}/workspaces/{ws}/pipelines/{catalog.pipeline_id}/inputs"
    preview = (await client.get(url, headers=user.headers)).json()
    assert preview["format"] == 2
    inputs = {row["name"]: row for row in preview["inputs"]}
    assert inputs["research.quote_check"]["choices"] == ids[:2]
    assert inputs["research.quote_check"]["steps"] == ["summarize", "verify"]
    assert inputs["style"]["choices"] == []
    assert inputs["style"]["required"] is False
    assert "Check." not in str(preview)
    other = await make_user("other_v2")
    assert (await client.get(url, headers=other.headers)).status_code == 404
    assert (await client.get(url)).status_code == 401
    await add_member(client, ws, user, other)
    assert (await client.get(url, headers=other.headers)).status_code == 403
    editor = await make_user("editor_v2")
    await add_member(client, ws, user, editor, "editor")
    assert (await client.get(url, headers=editor.headers)).json() == preview
    for selected, status in ((ids[:1], 201), (ids[:2], 422), (ids[2:], 422), ([], 201)):
        assert (
            await new_task(client, ws, user, catalog, resource_ids=selected)
        ).status_code == status


async def test_manual_search_plan(settings):
    pipeline = load_pipeline(Path("pipelines/search_plan/1.0.0.yaml"))
    rows = resources("research")
    chosen = [rows["research.query_plan"], rows["research.library_scope"]]
    services = await modules.task_services(settings, 7, chosen, Services(), pipeline)
    calls = []

    class Planner:
        async def call(self, *, messages, step_index, **kwargs):
            from autolab_engine.enums import FinishReason
            from autolab_engine.llm import CallResult

            calls.append(step_index)
            for row in chosen:
                assert (row.content in messages[-1].content) == (step_index == 0)
            data = (
                {"sections": [{"heading": "weekend library visits"}]}
                if step_index == 0
                else {"text": "Look for reports with counts by day of the week."}
            )
            return CallResult(1, json.dumps(data), data, FinishReason.STOP)

    assert not any(step.kind in ("search", "fetch") for step in pipeline.steps)
    result = await run_pipeline(
        task=TaskInput(1, "Library", "Plan a study of library visits."),
        pipeline=pipeline,
        model=ModelInfo("mock", 4096),
        llm=Planner(),
        services=services,
    )
    assert calls == [0, 1]
    assert "weekend library visits" in result.work.markdown
    assert "counts by day" in result.work.markdown
    assert not result.work.facts
