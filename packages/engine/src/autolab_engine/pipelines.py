"""Pipeline files: format and validation (drafts/pipeline_spec.md).

A file is pipelines/<name>/<version>.yaml. Syncing files into AutoLab's
database is in the backend (autolab.control.sync).
"""

import hashlib
import re
from pathlib import Path
from typing import Any, Literal

import yaml
from jsonschema import Draft202012Validator, SchemaError
from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator

from autolab_engine import templates

# Step kinds -> does the kind call a model? (pipeline_spec.md, section 4)
KINDS: dict[str, bool] = {
    "plan": True,
    "search": False,
    "fetch": False,
    "summarize": True,
    "verify": True,
    "synthesize": True,
    "write": True,
    # deep research (kinds/deep.py)
    "plan_each": True,
    "gaps": True,
    "group": True,
    "abstract": True,
    # deep research 1.3.0: parts, longer text, intro and conclusion
    "dedup": True,
    "subplan": True,
    "write_parts": True,
    "cover": True,
    "check_text": True,
    "compose": True,
    "assemble": False,
    # code (kinds/code.py)
    "code_write": True,
    "code_check": False,
    "code_fix": True,
    "code_review": True,
}

# Kinds that may ask about several items at once (config.batch_size).
BATCH_KINDS = {"verify", "group", "check_text"}

VERSION = re.compile(r"^(\d+)\.(\d+)\.(\d+)$")


# Size classes of models (enum model_size_class, migration 0008). A config
# value may be a map by class (drafts/token_budgets.md, phase 3):
#   max_facts: { small: 3, medium: 5, large: 8 }
# A class without a key takes the next smaller one: large_think -> large
# -> medium -> small. So 'small' is required.
SIZE_FALLBACK = {
    "small": ["small"],
    "medium": ["medium", "small"],
    "large": ["large", "medium", "small"],
    "small_think": ["small_think", "small"],
    "medium_think": ["medium_think", "medium", "small"],
    "large_think": ["large_think", "large", "medium", "small"],
}


def is_size_map(value: Any) -> bool:
    return isinstance(value, dict) and any(key in SIZE_FALLBACK for key in value)


def size_map_problem(value: dict) -> str | None:
    unknown = [key for key in value if key not in SIZE_FALLBACK]
    if unknown:
        return f"unknown size class {', '.join(map(str, unknown))}"
    if "small" not in value:
        return "a size map needs a 'small' value (the default)"
    return None


def for_size(config: dict[str, Any], size_class: str) -> dict[str, Any]:
    """The config with every size map replaced by the value for this class."""
    found = {}
    for name, value in config.items():
        if is_size_map(value):
            key = next(k for k in SIZE_FALLBACK[size_class] if k in value)
            value = value[key]
        found[name] = value
    return found


class PipelineError(Exception):
    """A pipeline file is invalid, or sync found a problem."""


class LlmBlock(BaseModel):
    model_config = ConfigDict(extra="forbid")

    system: str | None = None
    prompt: str
    output: dict[str, Any]
    temperature: float = Field(default=0.2, ge=0, le=2)
    max_tokens: int = Field(default=512, gt=0, le=8192)
    max_attempts: int = Field(default=2, ge=1, le=5)


class InputSlot(BaseModel):
    model_config = ConfigDict(extra="forbid")
    kind: Literal["skill", "context", "mcp_search", "mcp_context"]
    resource: str | None = Field(default=None, min_length=1, max_length=100)
    required: bool = Field(default=False, strict=True)
    max_chars: int = Field(default=8000, ge=1, le=8000, strict=True)
    fallback: Literal["searxng"] | None = None

    @model_validator(mode="after")
    def check_options(self) -> "InputSlot":
        if self.kind == "mcp_search":
            if self.required == bool(self.fallback) or "max_chars" in self.model_fields_set:
                raise ValueError("search needs either required: true or fallback: searxng")
        elif self.fallback:
            raise ValueError("only search supports fallback")
        return self


class Step(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    id: str = Field(pattern=r"^[a-z][a-z0-9_]*$")
    kind: str
    # One reference '<step id>.<field>', or a list of them: their lists
    # are joined (e.g. the facts of several research rounds).
    from_: str | list[str] | None = Field(default=None, alias="from")
    for_each: str | list[str] | None = None
    instructions: list[str] = []
    skills: list[str] = []
    context: list[str] = []
    tools: list[str] = []
    config: dict[str, Any] = {}
    llm: LlmBlock | None = None
    summary: str | None = None

    @property
    def source(self) -> str | list[str] | None:
        """The input reference(s), from `from` or `for_each`."""
        return self.for_each or self.from_

    @property
    def refs(self) -> list[str]:
        source = self.source
        if source is None:
            return []
        return [source] if isinstance(source, str) else list(source)


class Revise(BaseModel):
    model_config = ConfigDict(extra="forbid")

    rerun_from: str
    note: str


class PipelineFile(BaseModel):
    model_config = ConfigDict(extra="forbid")

    format: Literal[1, 2] = 1
    inputs: dict[str, InputSlot] = {}
    pipeline: str
    version: str = Field(pattern=VERSION.pattern)
    description: str | None = None
    evidence: Literal["required", "none"]
    steps: list[Step] = Field(min_length=1)
    revise: Revise | None = None

    @model_validator(mode="after")
    def check_steps(self) -> "PipelineFile":
        self.check_access()
        problems: list[str] = []
        seen: list[str] = []
        for step in self.steps:
            where = f"step '{step.id}'"
            if step.id in seen:
                problems.append(f"{where}: the id is used twice")
            if step.kind not in KINDS:
                problems.append(f"{where}: unknown kind '{step.kind}'")
            elif KINDS[step.kind] and step.llm is None:
                problems.append(f"{where}: kind '{step.kind}' needs an llm block")
            elif not KINDS[step.kind] and step.llm is not None:
                problems.append(f"{where}: kind '{step.kind}' does not call a model")
            if step.from_ and step.for_each:
                problems.append(f"{where}: use 'from' or 'for_each', not both")
            for ref in step.refs:
                if ref.split(".")[0] not in seen:
                    problems.append(f"{where}: '{ref}' must point to an earlier step")
            for name, text in _templates(step):
                if error := templates.check(text):
                    problems.append(f"{where}: template '{name}': {error}")
            if step.llm is not None:
                problems += [f"{where}: {p}" for p in _schema_problems(step.llm.output)]
            for name, value in step.config.items():
                if is_size_map(value) and (problem := size_map_problem(value)):
                    problems.append(f"{where}: config '{name}': {problem}")
            if "batch_size" in step.config:
                problems += [f"{where}: {p}" for p in _batch_problems(step)]
            seen.append(step.id)
        if self.revise is not None:
            if self.revise.rerun_from not in seen:
                problems.append(f"revise: unknown step '{self.revise.rerun_from}'")
            if error := templates.check(self.revise.note):
                problems.append(f"revise: template 'note': {error}")
        if problems:
            raise ValueError("; ".join(problems))
        return self

    def check_access(self) -> None:
        if self.format == 1:
            if "inputs" in self.model_fields_set or any(
                step.model_fields_set & {"skills", "context", "tools", "instructions"}
                for step in self.steps
            ):
                raise ValueError("step resources require format: 2")
            return
        modules = [slot for slot in self.inputs.values() if slot.kind.startswith("mcp_")]
        if sum(slot.kind == "mcp_search" for slot in modules) > 1:
            raise ValueError("only one search module is allowed per task")
        readers = [slot for slot in modules if slot.kind == "mcp_context"]
        if len(readers) > 1 and any(not slot.resource for slot in readers):
            raise ValueError("multiple context modules need explicit resource names")
        names = set()
        for key, slot in self.inputs.items():
            name = (slot.kind, slot.resource or key)
            if not re.fullmatch(r"[a-z][a-z0-9_]*", key) or name in names:
                raise ValueError(f"invalid or ambiguous input '{key}'")
            names.add(name)
        used = set()
        last_external = max(
            (i for i, s in enumerate(self.steps) if s.kind in ("search", "fetch")), default=-1
        )
        for i, step in enumerate(self.steps):
            if (step.instructions or step.context or step.skills) and not step.llm:
                raise ValueError(f"{step.id}: text requires an llm step")
            if any(not line.strip() for line in step.instructions):
                raise ValueError(f"{step.id}: empty instruction")
            if i <= last_external and (step.context or step.skills):
                raise ValueError(f"{step.id}: attached text cannot precede search or fetch")
            if len(step.tools) != int(step.kind == "search"):
                raise ValueError(f"{step.id}: only search takes one tool")
            refs = step.skills + step.context + step.tools
            if len(set(refs)) != len(refs):
                raise ValueError(f"{step.id}: duplicate input")
            for keys, kinds in (
                (step.skills, ("skill",)),
                (step.context, ("context", "mcp_context")),
                (step.tools, ("mcp_search",)),
            ):
                for key in keys:
                    if key not in self.inputs or self.inputs[key].kind not in kinds:
                        raise ValueError(f"{step.id}: unknown or incompatible input '{key}'")
            used.update(refs)
        if unused := self.inputs.keys() - used:
            raise ValueError(f"unused inputs: {sorted(unused)}")

    def step_index(self, step_id: str) -> int:
        return next(i for i, step in enumerate(self.steps) if step.id == step_id)


def _templates(step: Step) -> list[tuple[str, str]]:
    found = [("summary", step.summary)] if step.summary else []
    if step.llm is not None:
        found.append(("prompt", step.llm.prompt))
        if step.llm.system:
            found.append(("system", step.llm.system))
    return found


def _batch_problems(step: Step) -> list[str]:
    """A batch step answers {"answers": [{"n": <int>, ...}, ...]}."""
    if step.kind not in BATCH_KINDS:
        return [f"kind '{step.kind}' cannot use batch_size"]
    output = step.llm.output if step.llm else {}
    answers = output.get("properties", {}).get("answers", {})
    entry = answers.get("items", {}) if answers.get("type") == "array" else {}
    if "answers" not in output.get("required", []) or "n" not in entry.get("required", []):
        return ["with batch_size the output must be {answers: [{n, ...}]} (n required)"]
    return []


def _schema_problems(schema: dict[str, Any]) -> list[str]:
    try:
        Draft202012Validator.check_schema(schema)
    except SchemaError as exc:
        return [f"output is not a valid JSON schema: {exc.message}"]
    if schema.get("type") != "object":
        return ["output must be a JSON object (type: object)"]
    return []


def version_key(version: str) -> tuple[int, int, int]:
    major, minor, patch = VERSION.match(version).groups()
    return int(major), int(minor), int(patch)


def file_hash(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def parse_pipeline(text: str, where: str) -> PipelineFile:
    """Parse and validate the text of a pipeline file. `where` names it in
    error messages."""
    try:
        data = yaml.safe_load(text)
        return PipelineFile.model_validate(data)
    except (yaml.YAMLError, ValidationError) as exc:
        raise PipelineError(f"{where}: {exc}") from exc


def load_pipeline(path: Path) -> PipelineFile:
    """Read and validate one file. Name and version must match the path."""
    try:
        text = path.read_text(encoding="utf-8")
    except OSError as exc:
        raise PipelineError(f"{path}: {exc}") from exc
    pipeline = parse_pipeline(text, str(path))
    if pipeline.pipeline != path.parent.name or pipeline.version != path.stem:
        raise PipelineError(
            f"{path}: the file says {pipeline.pipeline} {pipeline.version}; "
            "it must match the folder and file name"
        )
    return pipeline
