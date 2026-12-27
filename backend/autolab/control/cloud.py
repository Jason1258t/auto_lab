"""Resolve a workspace connection at call time. Only control can read its token."""

import logging
from dataclasses import dataclass

import httpx
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import async_sessionmaker

from autolab.config import ModuleSettings, Settings
from autolab.db.models import Workspace
from autolab.db.models.tasks import WorkspaceMcpServer, WorkspaceResource
from autolab.gateway_store import GatewayStore
from autolab.services.cloud import binding, public_address


@dataclass(frozen=True)
class RegisteredTool:
    settings: Settings
    sessions: async_sessionmaker
    workspace_id: int
    resource: WorkspaceResource

    async def observe(self, *, responded: bool) -> None:
        # Keep diagnostics independent of the task transaction and never log payloads.
        column = (
            WorkspaceMcpServer.last_response_at if responded else WorkspaceMcpServer.last_attempt_at
        )
        try:
            async with self.sessions() as db:
                await db.execute(
                    update(WorkspaceMcpServer)
                    .where(WorkspaceMcpServer.resource_id == self.resource.id)
                    .values({column: func.clock_timestamp()})
                )
                await db.commit()
        except Exception:
            logging.getLogger(__name__).warning(
                "Could not record MCP timing for %s", self.resource.id
            )

    async def resolve(self) -> ModuleSettings:
        async with self.sessions() as db:
            server = await db.scalar(
                select(WorkspaceMcpServer)
                .join(WorkspaceResource)
                .join(Workspace)
                .where(
                    WorkspaceMcpServer.resource_id == self.resource.id,
                    Workspace.id == self.workspace_id,
                    Workspace.owner_id == WorkspaceMcpServer.owner_id,
                    Workspace.archived_at.is_(None),
                )
            )
            if not server:
                raise ValueError("MCP connection unavailable")
            token = None
            if server.secret_id:
                token = await GatewayStore(self.settings).read_module(
                    server.secret_id, binding(server, self.resource)
                )
            return ModuleSettings(
                url=server.endpoint,
                tool=server.tool,
                kind=self.resource.kind,
                workspaces=[self.workspace_id],
                token=token,
            )


class LimitedStream(httpx.AsyncByteStream):
    def __init__(self, stream):
        self.stream = stream

    async def __aiter__(self):
        remaining = 2 * 1024 * 1024
        async for chunk in self.stream:
            remaining -= len(chunk)
            if remaining < 0:
                raise ValueError("MCP response too large")
            yield chunk

    async def aclose(self):
        await self.stream.aclose()


class PublicTransport(httpx.AsyncHTTPTransport):
    """Pin each request to a validated IP. Keep the original Host and TLS name."""

    def __init__(self, endpoint: httpx.URL):
        super().__init__(trust_env=False)
        self.endpoint = endpoint

    async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
        if request.url != self.endpoint:
            raise ValueError("MCP target changed")
        address = await public_address(request.url)
        request.extensions["sni_hostname"] = request.url.raw_host.decode()
        request.url = request.url.copy_with(host=address)
        request.headers["Accept-Encoding"] = "identity"
        response = await super().handle_async_request(request)
        if (
            response.is_redirect
            or response.headers.get("content-encoding", "identity") != "identity"
        ):
            await response.aclose()
            raise ValueError("Unexpected MCP response")
        response.stream = LimitedStream(response.stream)
        return response
