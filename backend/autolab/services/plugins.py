"""Version 1 plugins derive one context input from the current task. No I/O."""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, TypeAdapter


class Manifest(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    version: Literal[1]
    input: str = Field(min_length=1, max_length=100)
    operation: Literal["number_lines", "unique_lines", "headings"]
    max_chars: int = Field(ge=1, le=8000)

    def run(self, task_input: str) -> str:
        lines = task_input.splitlines()
        if self.operation == "number_lines":
            result = [f"{i}. {line}" for i, line in enumerate(lines, 1)]
        elif self.operation == "headings":
            result = [line for line in lines if line.lstrip().startswith("#")]
        else:
            result = list(dict.fromkeys(line.strip() for line in lines if line.strip()))
        return "\n".join(result)[: self.max_chars].strip()


class ContainerManifest(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    version: Literal[2] = 2
    input: str = Field(pattern=r"^[a-zA-Z0-9_.-]{1,100}$")
    max_chars: int = Field(ge=1, le=8000)


def parse_manifest(content: str) -> Manifest | ContainerManifest:
    return TypeAdapter(Manifest | ContainerManifest).validate_json(content)
