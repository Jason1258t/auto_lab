"""Regression cases for the proposed policy, independent of the worker."""

import pytest

from quality.check_access import ROOT, load_pipeline, preview


@pytest.mark.parametrize(
    ("steps", "selected"),
    [
        ({"plan": ["brief"]}, {"brief": "context"}),
        ({"search": ["style"]}, {}),
        ({"write": ["search"]}, {}),
        ({"fetch": ["brief"]}, {}),
        ({"write": ["style"]}, {"style": "context"}),
        ({"missing": ["brief"]}, {}),
        ({"write": ["brief", "brief"]}, {}),
        ({}, {"brief": "context"}),
    ],
)
def test_invalid_binding(steps, selected):
    pipeline = load_pipeline(ROOT / "pipelines/research/1.3.0.yaml")
    with pytest.raises(ValueError):
        preview(pipeline, {"version": pipeline.version, "steps": steps}, selected)
