"""Offline design check. No resources are fetched or sent to a provider."""

from pathlib import Path

import yaml

from autolab_engine.pipelines import load_pipeline, version_key

ROOT = Path(__file__).resolve().parents[1]
KINDS = {
    "scope": "context",
    "query_plan": "skill",
    "brief": "context",
    "terms": "context",
    "patch": "context",
    "project": "mcp_context",
    "search": "mcp_search",
    **dict.fromkeys(
        "refactoring synthesis test_plan evidence style requirements conventions review".split(),
        "skill",
    ),
}


def preview(pipeline, policy, selected):
    if pipeline.version != policy["version"]:
        raise ValueError("Review the policy for the new version")
    steps = policy["steps"]
    if steps.keys() - {step.id for step in pipeline.steps}:
        raise ValueError("Unknown step")
    allowed = {slot for slots in steps.values() for slot in slots}
    if allowed - KINDS.keys() or selected.keys() - allowed:
        raise ValueError("Unknown or unused slot")
    if any(KINDS[key] != kind for key, kind in selected.items()):
        raise ValueError("Wrong resource kind")
    result = {}
    last_search = max((i for i, s in enumerate(pipeline.steps) if s.kind == "search"), default=-1)
    for i, step in enumerate(pipeline.steps):
        slots = steps.get(step.id, [])
        if len(slots) != len(set(slots)):
            raise ValueError("Duplicate slot")
        for slot in slots:
            if slot == "search":
                if step.kind != "search":
                    raise ValueError("Search requires a search step")
            elif step.llm is None or i <= last_search:
                raise ValueError("No injected text before external search or on non-model steps")
        result[step.id] = [slot for slot in slots if slot in selected]
    return result


def main():
    policies = yaml.safe_load(Path(__file__).with_name("pipeline_access.yaml").read_text())
    paths = list((ROOT / "pipelines").glob("*/*.yaml"))
    if policies.keys() != {path.parent.name for path in paths}:
        raise ValueError("Pipeline inventory changed")
    for name, policy in policies.items():
        path = max((p for p in paths if p.parent.name == name), key=lambda p: version_key(p.stem))
        pipeline = load_pipeline(path)
        actual = {
            s.id: s.skills + s.context + s.tools
            for s in pipeline.steps
            if s.skills or s.context or s.tools
        }
        if actual != policy["steps"] or any(
            slot.kind != KINDS[k] for k, slot in pipeline.inputs.items()
        ):
            raise ValueError(f"{name}: release differs from reviewed access")
        if pipeline.pipeline != name or any(preview(pipeline, policy, {}).values()):
            raise ValueError("Invalid default policy")
        selected = {k: KINDS[k] for slots in policy["steps"].values() for k in slots}
        plan = preview(pipeline, policy, selected)
        print(name, pipeline.version, len(plan), "steps")
        for step, slots in plan.items():
            if slots:
                print(" ", step, *slots)


if __name__ == "__main__":
    main()
