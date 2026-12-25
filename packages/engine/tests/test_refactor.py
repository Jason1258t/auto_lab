"""Offline refactoring with real static checks and scripted model replies."""

import json
from pathlib import Path

from autolab_engine.bindings import Bindings
from autolab_engine.enums import FinishReason
from autolab_engine.llm import CallResult
from autolab_engine.pipelines import load_pipeline
from autolab_engine.run import Services, run_pipeline
from autolab_engine.types import ModelInfo, TaskInput

ROOT = Path(__file__).resolve().parents[3]


def skill(pack, name):
    items = json.loads((ROOT / "starter" / pack / "items.json").read_text())
    return next(i["content"] for i in items if i["name"] == name and i["kind"] == "skill")


async def test_refactor(tmp_path):
    pipeline = load_pipeline(ROOT / "pipelines/refactor/1.0.0.yaml")
    assert pipeline.inputs["refactoring"].resource == "coding.refactor"
    assert pipeline.inputs["review"].resource == "coding.review"
    refactoring = skill("refactor", "coding.refactor")
    review = skill("coding", "coding.review")
    original = "def valid(n):\n    result = n <= 50\n    return result"
    broken = "def valid(n)\n    return n < 50"
    fixed = "def valid(n):\n    return n < 50"
    issue = "valid(50) now returns False instead of True"
    plan = "Inline the local result"
    replies = iter(
        [
            {"api": "valid(n)", "behavior": "R1: inclusive upper bound"},
            {"files": [{"path": "module.py", "purpose": plan}]},
            {"code": broken},
            {"code": fixed},
            {"issues": [issue]},
        ]
    )
    prompts = []

    class Model:
        async def call(self, *, messages, schema, **kwargs):
            prompts.append(messages[-1].content)
            data = next(replies)
            return CallResult(len(prompts), json.dumps(data), data, FinishReason.STOP)

    result = await run_pipeline(
        task=TaskInput(1, "Refactor", original),
        pipeline=pipeline,
        model=ModelInfo("mock", 8192),
        llm=Model(),
        services=Services(bindings=Bindings(skills={"refactoring": refactoring, "review": review})),
        out_dir=tmp_path,
    )
    assert len(result.summaries) == 7
    assert len(prompts) == 5
    assert all(original in p for p in prompts)
    assert all(refactoring in p and review not in p for p in prompts[:-1])
    assert "inclusive upper bound" in prompts[1] and plan in prompts[2]
    assert broken in prompts[3] and "syntax error" in prompts[3]
    assert review in prompts[-1] and refactoring not in prompts[-1]
    assert fixed in prompts[-1] and plan not in prompts[-1]
    assert result.work is not None
    assert fixed in result.work.markdown and issue in result.work.markdown
    assert "No problems found." in result.work.markdown
