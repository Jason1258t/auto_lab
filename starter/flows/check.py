"""Offline smoke tests. Never execute generated Python."""

import asyncio
import json
from pathlib import Path

import httpx
import jsonschema

from autolab.api.routers.library import ItemIn
from autolab_engine.bindings import Bindings
from autolab_engine.enums import FinishReason
from autolab_engine.llm import CallResult
from autolab_engine.pipelines import parse_pipeline
from autolab_engine.run import Services, run_pipeline
from autolab_engine.types import ModelInfo, TaskInput

ROOT = Path(__file__).parent
STUDIES = [f"Study {i} enrolled {i * 10} adults." for i in range(1, 4)]
FIXED = "def double(x):\n    return x * 2\n"


CONTRACT = "double(x) returns twice x. double(3) -> 6, double(0) -> 0."


class Model:
    async def call(self, *, messages, schema, **kwargs):
        prompt = messages[-1].content
        match schema["required"][0]:
            case "queries":
                data = {"queries": ["adult study enrollment"]}
            case "facts":
                quote = next(q for q in STUDIES if q in prompt)
                data = {
                    "facts": [
                        {"claim": quote, "quote": quote},
                        {"claim": "False result", "quote": "Invented quote"},
                    ]
                }
            case "answers":
                assert "Invented quote" not in prompt
                verdict = "partly" if STUDIES[2] in prompt else "supported"
                data = {"answers": [{"n": 1, "verdict": verdict}]}
            case "summary" if "sections" in schema["properties"]:
                data = {
                    "summary": "Enrollment review",
                    "sections": [{"heading": "Samples", "fact_numbers": [1, 2]}],
                }
            case "paragraph":
                data = {
                    "paragraph": "Study 1 enrolled 10 adults [1]. Study 2 enrolled 20 adults [2]."
                }
            case "summary":
                data = {
                    "summary": CONTRACT,
                    "files": [
                        {"path": "main.py", "purpose": "Implement double"},
                        {"path": "test_main.py", "purpose": "Test double"},
                    ],
                }
            case "code" if "static checker" in prompt:
                data = {"code": FIXED}
            case "code" if 'Write the complete file "main.py"' in prompt:
                data = {"code": "def double(x):\n    return missing\n"}
            case "code":
                data = {
                    "code": """import unittest
from main import double


class TestDouble(unittest.TestCase):
    def test_double(self):
        self.assertEqual(double(3), 6)
        self.assertEqual(double(0), 0)
"""
                }
            case "usage":
                data = {"usage": "Run python -m unittest"}
            case _:
                raise AssertionError(schema)
        jsonschema.validate(data, schema)
        return CallResult(1, json.dumps(data), data, FinishReason.STOP)


async def search(query, limit):
    return [{"url": f"https://{i}.example.org/", "title": q} for i, q in enumerate(STUDIES)]


async def resolve(host):
    return ["93.184.216.34"]


def page(request):
    return httpx.Response(200, text=(STUDIES[int(request.url.host[0])] + " ") * 24)


def resources():
    return {
        item.name: item
        for pack in ("research", "coding", "modules")
        for raw in json.loads((ROOT.parent / pack / "items.json").read_text())
        for item in [ItemIn.model_validate(raw)]
    }


async def exercise(item, pipeline, research, http):
    catalog = resources()
    allowed = (
        {
            "evidence": {"summarize", "verify"},
            "terms": {"summarize"},
            "synthesis": {"synthesize", "write"},
            "style": {"write"},
        }
        if research
        else {
            "requirements": {"spec"},
            "brief": {"spec"},
            "project": {"spec"},
            "conventions": {"write", "fix"},
            "style": {"usage"},
        }
    )
    values = {"style": "Use short sentences. STYLE_ONLY"}
    if not research:
        values["conventions"] = "Use clear names. CODE_ONLY"
        values["project"] = json.loads((ROOT.parent / "modules/project.json").read_text())["text"]
    bindings = Bindings()
    for slot, spec in pipeline.inputs.items():
        if spec.resource:
            row = catalog[spec.resource]
            assert row.kind == spec.kind
            values[slot] = row.content
        if spec.kind == "skill":
            bindings.skills[slot] = values[slot]
        elif spec.kind == "context":
            bindings.context[slot] = values[slot]

    calls = []
    seen = []

    async def lookup(query, limit):
        calls.append((query, limit))
        return await search(query, limit)

    async def read():
        calls.append("read")
        return values["project"]

    if research:
        assert catalog["modules.literature"].content == "literature.search"
        bindings.searches["search"] = lookup
    else:
        assert catalog["modules.project"].content == "project.read"
        bindings.readers["project"] = read

    class Capture(Model):
        async def call(self, *, messages, step_index, **kwargs):
            step = pipeline.steps[step_index].id
            seen.append(step)
            prompt = messages[-1].content
            for key, steps in allowed.items():
                assert (values[key] in prompt) == (step in steps), (step, key)
                assert all(values[key] not in m.content for m in messages[:-1])
            if step in {"synthesize", "write"} and research:
                assert all(f'Evidence: "{q}"' in prompt for q in STUDIES[:2])
                assert STUDIES[2] not in prompt and "Invented quote" not in prompt
            if not research and step != "spec":
                assert CONTRACT in prompt and "test_main.py" in prompt
                assert "R1:" not in prompt and "Sprout" not in prompt
            return await super().call(messages=messages, **kwargs)

    result = await run_pipeline(
        task=TaskInput(
            1, item.name, "Compare adult enrollment" if research else "Double an integer"
        ),
        pipeline=pipeline,
        model=ModelInfo("mock", 8192, size_class="small"),
        llm=Capture(),
        services=Services(http=http, resolver=resolve, bindings=bindings),
    )
    assert calls == ([("adult study enrollment", 8)] if research else ["read"])
    assert seen == (
        ["plan"] + ["summarize"] * 3 + ["verify"] * 3 + ["synthesize", "write"]
        if research
        else ["spec", "write", "write", "fix", "usage"]
    )
    return result


async def main():
    items = [ItemIn.model_validate(x) for x in json.loads((ROOT / "items.json").read_text())]
    assert sorted(x.name for x in items) == ["flows.literature", "flows.python"]
    async with httpx.AsyncClient(transport=httpx.MockTransport(page)) as http:
        for item in items:
            assert item.version == 2 and item.kind == "pipeline"
            assert item.content == (ROOT / (item.name.split(".")[1] + ".yaml")).read_text()
            pipeline = parse_pipeline(item.content, item.name)
            research = item.name == "flows.literature"
            assert str(pipeline.version) == "2.1.0"
            result = await exercise(item, pipeline, research, http)
            out = result.outputs
            assert result.work
            if research:
                assert len(out["summarize"]["facts"]) == 3
                assert len(out["verify"]["facts"]) == 2
                assert {f["quote"] for f in result.work.facts} == set(STUDIES[:2])
                for fact in result.work.facts:
                    assert fact["source"]["url"] in result.work.markdown
            else:
                assert out["check"]["problems"] > 0 and out["fix"]["fixed"] == 1
                assert out["check2"]["problems"] == 0
                files = out["check2"]["files"]
                assert [f["path"] for f in files] == ["main.py", "test_main.py"]
                assert files[1]["code"] == out["write"]["files"][1]["code"]
                assert "from main import double" in files[1]["code"]
                assert FIXED in result.work.markdown and "test_main.py" in result.work.markdown
            print(item.name, result.summaries)


if __name__ == "__main__":
    asyncio.run(main())
