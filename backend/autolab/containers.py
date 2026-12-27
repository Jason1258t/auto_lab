"""Private, one-request connections between API or Control and the local cloud host."""

import asyncio
import json
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from autolab.config import Settings

Kind = Literal["mcp_search", "mcp_context", "plugin"]
State = Literal["stopped", "starting", "running", "ready", "failed", "offline", "stopping", "busy"]
MAX_FRAME = 512 * 1024


class Image(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=1, max_length=100)
    image_id: str = Field(pattern=r"^sha256:[0-9a-f]{64}$")
    kind: Literal["python", "plugin", "mcp_search", "mcp_context"]

    def supports(self, image_id: str, kind: Kind, python: bool) -> bool:
        return self.image_id == image_id and self.kind == ("python" if python else kind)


class Status(BaseModel):
    images: list[Image]
    states: dict[int, tuple[int, State]]


class Request(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    workspace_id: int = Field(gt=0)
    resource_id: int | None = Field(default=None, gt=0)
    arguments: dict = {}


class CloudError(Exception):
    pass


class CloudBusy(CloudError):
    pass


def frame(data: dict) -> bytes:
    line = json.dumps(data, ensure_ascii=False, allow_nan=False).encode() + b"\n"
    if len(line) > MAX_FRAME:
        raise ValueError("Frame too large")
    return line


async def request(settings: Settings, body: Request) -> dict:
    if not settings.cloud_socket:
        raise CloudError
    try:
        async with asyncio.timeout(18 if body.resource_id else 3):
            reader, writer = await asyncio.open_unix_connection(
                settings.cloud_socket, limit=MAX_FRAME
            )
            try:
                writer.write(frame(body.model_dump()))
                await writer.drain()
                data = json.loads(await reader.readline())
                if data.get("error") == "busy":
                    raise CloudBusy
                if not isinstance(data.get("result"), dict):
                    raise CloudError
                return data["result"]
            finally:
                writer.close()
    except (OSError, ValueError, RecursionError, AttributeError):
        raise CloudError from None


async def status(settings: Settings, workspace_id: int) -> Status | None:
    try:
        return Status.model_validate(await request(settings, Request(workspace_id=workspace_id)))
    except (CloudError, ValueError):
        return None


class HostedTool:
    def __init__(self, settings: Settings, workspace_id: int, resource_id: int):
        self.settings = settings
        self.workspace_id = workspace_id
        self.resource_id = resource_id

    async def invoke(self, arguments: dict) -> dict:
        return await request(
            self.settings,
            Request(
                workspace_id=self.workspace_id, resource_id=self.resource_id, arguments=arguments
            ),
        )
