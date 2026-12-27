"""Private control protocol v2. One sequential conversation per worker connection."""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, NonNegativeInt, PositiveInt, SecretStr

from autolab_engine.gateway import Message
from autolab_engine.pipelines import PipelineFile
from autolab_engine.types import ModelInfo, TaskInput

MAX_FRAME = 32 * 1024 * 1024
PULSE = 5
TTL = PULSE * 4
Identifier = Annotated[str, Field(pattern=r"^[a-zA-Z0-9][a-zA-Z0-9_-]{0,62}$")]


class Packet(BaseModel):
    model_config = ConfigDict(extra="forbid", hide_input_in_errors=True)


class Stats(Packet):
    ram_mb: NonNegativeInt
    vram_mb: NonNegativeInt | None
    cpu_percent: float = Field(ge=0, le=100)


class ProviderCapability(Packet):
    api: Identifier
    models: list[str] | None = None

    def supports(self, api: str, model: str) -> bool:
        return self.api == api and (self.models is None or model in self.models)


class Registration(Packet):
    version: Literal[2]
    worker_id: Identifier
    pool: Identifier
    token: SecretStr
    providers: dict[PositiveInt, ProviderCapability]
    stats: Stats


class Assignment(Packet):
    provider_id: PositiveInt
    task: TaskInput
    model: ModelInfo
    pipeline: PipelineFile
    step_id: str
    step_index: NonNegativeInt
    outputs: dict[str, dict]
    note: str | None
    instructions: str


class Ask(Packet):
    messages: list[Message]
    attempt: PositiveInt
    max_tokens: PositiveInt


class Search(Packet):
    query: str
    limit: PositiveInt
