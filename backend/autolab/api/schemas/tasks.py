"""Request and response bodies for tasks."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from autolab.db.models.enums import TaskStatus, TaskStepStatus
from autolab.services.research import Origin


class ResourceIn(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    kind: Literal["skill", "context", "mcp_search", "mcp_context", "plugin"]
    name: str = Field(min_length=1, max_length=100)
    content: str = Field(min_length=1, max_length=8000)


class ResourceOut(ResourceIn):
    model_config = ConfigDict(from_attributes=True)
    id: int


class PipelineInputOut(BaseModel):
    kind: Literal["skill", "context", "mcp_search", "mcp_context"]
    name: str | None
    required: bool
    max_chars: int | None
    steps: list[str]
    choices: list[int]


class InputPreviewOut(BaseModel):
    format: int
    inputs: list[PipelineInputOut]


class TaskIn(BaseModel):
    based_on_publication_id: int | None = Field(default=None, ge=1)
    origin: Origin | None = None
    pipeline_version_id: int | None = Field(default=None, ge=1)
    resource_ids: list[int] = Field(default_factory=list, max_length=12)
    title: str = Field(min_length=1, max_length=300)
    input: str = Field(min_length=1, max_length=20_000)
    pipeline_id: int
    provider_id: int
    model_id: int
    # Not sent = the creator reviews. null = no assigned reviewer (any
    # editor or reviewer of the workspace can review).
    reviewer_id: int | None = None


class TaskUpdate(BaseModel):
    """Only the fields that are sent are changed."""

    resource_ids: list[int] | None = Field(default=None, max_length=12)
    title: str | None = Field(default=None, min_length=1, max_length=300)
    input: str | None = Field(default=None, min_length=1, max_length=20_000)
    provider_id: int | None = None
    model_id: int | None = None
    reviewer_id: int | None = None


class TaskOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    workspace_id: int
    title: str
    input: str
    status: TaskStatus
    pipeline_name: str
    pipeline_version: str
    pipeline_version_id: int
    provider_id: int
    model_id: int
    created_by: int | None
    reviewer_id: int | None
    created_at: datetime
    started_at: datetime | None
    finished_at: datetime | None


class TaskStepOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    step_index: int
    # From the pipeline file; None if the file cannot be read.
    step_id: str | None = None
    kind: str | None = None
    status: TaskStepStatus
    summary: str | None
    review_id: int | None
    started_at: datetime | None
    finished_at: datetime | None


class PlanStepOut(BaseModel):
    """One step of the task's pipeline version, from its file."""

    step_id: str
    kind: str


class OriginOut(BaseModel):
    source: str | None
    revision: int | None
    sha256: str


class TaskDetailOut(TaskOut):
    origin: OriginOut | None = None
    allowed_actions: list[str]
    blocked_actions: dict[str, str]
    work_revision: int | None
    publication_id: int | None
    failure_code: str | None = None
    failure_resource_id: int | None = None
    wait_reason: str | None = None
    queued_at: datetime | None = None
    provider_name: str | None = None
    model_name: str | None = None
    resources: list[ResourceOut] = Field(default_factory=list)
    # All steps of the pipeline file, in order. `steps` is empty until the
    # worker starts the task; then it has a row per step (and more rows
    # for each revision after a rejected review).
    plan: list[PlanStepOut]
    steps: list[TaskStepOut]
