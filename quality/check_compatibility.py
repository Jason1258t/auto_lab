# ruff: noqa: E402
"""Run from the repository root with uv run --offline python quality/check_compatibility.py."""

import asyncio
import json
import sys
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import httpx
import jsonschema

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from tests.test_code_pipelines import fake_model as cli
from tests.test_deep_research import QUOTE, any_public, fake_model_13, fake_web
from tests.test_rofl_article import make_model

from autolab.config import ModuleSettings
from autolab.control import modules
from autolab.db.models.tasks import WorkspaceResource
from autolab_engine.enums import FinishReason
from autolab_engine.kinds import StepFailed
from autolab_engine.llm import CallResult
from autolab_engine.pipelines import load_pipeline, parse_pipeline, version_key
from autolab_engine.run import HANDLERS, Services, run_pipeline
from autolab_engine.types import ModelInfo, TaskInput


def inventory():
    flows = {}
    for folder in sorted((ROOT / "pipelines").iterdir()):
        files = list(folder.glob("*.yaml"))
        if files:
            flows[folder.name] = load_pipeline(max(files, key=lambda p: version_key(p.stem)))
    rows = []
    for path in sorted((ROOT / "starter").glob("*/items.json")):
        for item in json.loads(path.read_text()):
            name = item["name"]
            if item["kind"] == "pipeline":
                if name in flows:
                    raise ValueError(name)
                flows[name] = parse_pipeline(item["content"], name)
            else:
                rows.append(
                    WorkspaceResource(
                        id=len(rows) + 1,
                        name=f"{name} v{item['version']}",
                        kind=item["kind"],
                        content=item["content"],
                    )
                )
    if not rows or not flows or any(p.format != 2 for p in flows.values()):
        raise ValueError("Check Format 2 inventory")
    return flows, rows


def matches(p, row):
    name = row.name.rsplit(" ", 1)[0]
    return [
        k
        for k, s in p.inputs.items()
        if s.kind == row.kind
        and (name == (s.resource or k) or (s.resource is None and row.kind.startswith("mcp_")))
    ]


def sample(schema):
    if "enum" in schema:
        return schema["enum"][0]
    match schema.get("type"):
        case "object":
            return {k: sample(v) for k, v in schema["properties"].items()}
        case "array":
            return [sample(schema["items"]) for _ in range(max(1, schema.get("minItems", 1)))]
        case "integer" | "number":
            return schema.get("minimum", 1)
        case "boolean":
            return True
    return "Example"


class Model:
    def __init__(self, name):
        self.name = name

    async def call(self, *, messages, schema, **kwargs):
        fake = {
            "python_cli": cli,
            "deep_research": fake_model_13,
            "rofl_article": make_model(True),
        }.get(self.name)
        if fake:
            data = json.loads(fake(SimpleNamespace(messages=messages, schema=schema)))
        elif self.name == "research":
            data = {
                "queries": {"queries": ["sky blue reason"]},
                "facts": {"facts": [{"claim": QUOTE, "quote": QUOTE}]},
                "answers": {"answers": [{"n": 1, "verdict": "supported"}]},
                "summary": {
                    "summary": "Sky",
                    "sections": [{"heading": "Sky", "fact_numbers": [1]}],
                },
                "paragraph": {"paragraph": "The sky is blue [1]."},
            }[schema["required"][0]]
        else:
            data = sample(schema)
            if (
                self.name == "code"
                and "files" in data
                and schema["properties"]["files"]["items"].get("type") == "object"
            ):
                data["files"] = [
                    {"path": path, "purpose": "Double a number"}
                    for path in ("main.py", "test_main.py")
                ]
            if "code" in data:
                data["code"] = (
                    "print(2)\n" if "fix" in messages[0].content.lower() else "print(missing)\n"
                )
        jsonschema.validate(data, schema)
        return CallResult(1, json.dumps(data), data, FinishReason.STOP)


def require(ok, message):
    if not ok:
        raise ValueError(message)


async def check(p, rows, http):
    settings = SimpleNamespace(
        mcp_modules={
            r.content: ModuleSettings(
                url="https://localhost/mcp", tool=r.content, kind=r.kind, workspaces=[1]
            )
            for r in rows
            if r.kind.startswith("mcp_")
        }
    )
    calls = []

    async def invoke(module, args):
        calls.append(module.tool)
        if module.kind == "mcp_context":
            return {"text": "fixture " + module.tool}
        request = httpx.Request("GET", "http://searx.test/search", params={"q": args["query"]})
        return fake_web(request).json()

    slots = [matches(p, r) for r in rows]
    reject = len(rows) == 1 and len(slots[0]) != 1
    with patch.object(modules, "invoke", invoke):
        try:
            svc = await modules.task_services(
                settings,
                1,
                rows,
                Services(http=http, resolver=any_public, searxng_url="http://searx.test"),
                p,
            )
        except StepFailed as exc:
            if reject and str(exc) == f"Unmatched or duplicate workspace input '{rows[0].name}'":
                return "—"
            raise
        require(not reject and not calls, "Unexpected binding or eager call")
        bound = {s[0]: r for s, r in zip(slots, rows, strict=True)}
        seen = []

        def observe(handler):
            async def wrapped(ctx):
                step = ctx.step
                active = []
                for key, row in bound.items():
                    if row.kind == "mcp_search":
                        present = ctx.search is not None
                    else:
                        value = (
                            row.content
                            if row.kind == "skill"
                            else json.dumps(
                                "fixture " + row.content
                                if row.kind == "mcp_context"
                                else row.content,
                                ensure_ascii=False,
                            )
                        )
                        present = value in ctx.instructions
                    require(
                        present == (key in step.skills + step.context + step.tools),
                        f"{step.id} / {key}",
                    )
                    if present:
                        active.append(key)
                if active:
                    seen.append(step.id)
                return await handler(ctx)

            return wrapped

        with patch.dict(HANDLERS, {k: observe(v) for k, v in HANDLERS.items()}):
            result = await run_pipeline(
                task=TaskInput(1, "Example", "Explain the blue sky or double a number."),
                pipeline=p,
                model=ModelInfo("mock", 8192, size_class="small"),
                llm=Model(p.pipeline),
                services=svc,
            )
        require(len(result.outputs) == len(p.steps) and seen, "Missing steps")
        for key, row in bound.items():
            require(any(key in s.skills + s.context + s.tools for s in p.steps), f"Unused {key}")
            if row.kind.startswith("mcp_"):
                require(
                    row.content in calls
                    and (row.kind != "mcp_context" or calls.count(row.content) == 1),
                    f"MCP {key}",
                )
        return ", ".join(seen)


async def main():
    flows, rows = inventory()
    failures = []
    matrix = []
    async with httpx.AsyncClient(transport=httpx.MockTransport(fake_web)) as http:
        for name, p in flows.items():
            cells = []
            group = {}
            for row in rows:
                keys = matches(p, row)
                if len(keys) == 1:
                    group.setdefault(keys[0], row)
            for selected in [[r] for r in rows] + [list(group.values())]:
                try:
                    cells.append(await check(p, selected, http) if selected else "n/a")
                except Exception as exc:
                    cells.append("FAIL")
                    label = selected[0].name if len(cells) <= len(rows) else "set"
                    detail = f"{name} / {label}: {type(exc).__name__} {exc}"
                    failures.append(detail[:300])
            matrix.append(cells)
    flat = [c for line in matrix for c in line[:-1]]
    rejected = flat.count("—")
    passed = len(flat) - rejected - flat.count("FAIL")
    sets = sum(line[-1] not in ("FAIL", "n/a") for line in matrix)
    summary = (
        f"{len(flat)} pairs. {passed} passed, {rejected} rejected. "
        f"{sets} sets passed. {len(failures)} failures."
    )
    print(summary, *failures, sep="\n")
    lines = [
        "# Format 2 compatibility",
        "",
        summary,
        "",
        "Run `uv run --offline python quality/check_compatibility.py` from the repository "
        "root to regenerate this file after adding resources.",
        "The check reads the latest YAML release in each pipeline folder and all "
        "starter/*/items.json files. Drafts use the stored JSON content.",
        "",
        "Step IDs show direct access in real engine handlers after worker binding. A dash "
        "means the worker explicitly rejected an unmatched or ambiguous input. This is "
        "expected. FAIL means a check or fixture needs investigation and exits nonzero.",
        "The set uses the first matching resource per slot in file order. Its cell lists the "
        "union of active steps. n/a means no matches.",
        "",
        "Model replies, DNS, HTTP and MCP calls are local fixtures. This checks routing and "
        "execution, without a database, queue, live provider or assessment of output quality.",
        "",
        "| Resource | " + " | ".join(f"{n} {p.version}" for n, p in flows.items()) + " |",
        "| --- " * (len(flows) + 1) + "|",
    ]
    for label, cells in zip(
        [r.name for r in rows] + ["**Set**"], zip(*matrix, strict=True), strict=True
    ):
        lines.append(f"| {label} | " + " | ".join(cells) + " |")
    lines.extend(["", *["- " + f.replace("\n", " ") for f in failures]])
    (ROOT / "docs/COMPATIBILITY.md").write_text("\n".join(lines).rstrip() + "\n")
    return int(bool(failures))


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
