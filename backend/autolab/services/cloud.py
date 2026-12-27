"""Workspace-owned Streamable HTTP tools. The public resource holds only a tool label."""

import asyncio
import ipaddress
from uuid import uuid4

import httpx
from pydantic import SecretStr
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from autolab.db.models import Workspace
from autolab.db.models.tasks import TaskResource, WorkspaceMcpServer, WorkspaceResource
from autolab.errors import AppError
from autolab.gateway_store import GatewayStore, StoreError
from autolab.services.permissions import (
    WorkspaceAccess,
    lock_workspace,
    require_not_archived,
    require_owner,
)
from autolab.services.resources import insert_resource
from autolab_engine.web import resolve


async def public_address(endpoint: httpx.URL) -> str:
    if (
        endpoint.scheme != "https"
        or not endpoint.host
        or endpoint.userinfo
        or endpoint.query
        or endpoint.fragment
        or "%" in endpoint.host
    ):
        raise ValueError
    async with asyncio.timeout(5):
        addresses = await resolve(endpoint.raw_host.decode())
    if not addresses:
        raise ValueError
    for value in addresses:
        address = ipaddress.ip_address(value)
        if not address.is_global or address.is_multicast or address.is_reserved:
            raise ValueError
        if isinstance(address, ipaddress.IPv6Address) and (
            address.ipv4_mapped or address.sixtofour or address.teredo
        ):
            raise ValueError
    return addresses[0]


def binding(server: WorkspaceMcpServer, resource: WorkspaceResource) -> dict:
    return dict(
        workspace_id=resource.workspace_id,
        resource_id=resource.id,
        owner_id=server.owner_id,
        endpoint=server.endpoint,
        tool=server.tool,
        kind=resource.kind,
    )


async def register(
    db: AsyncSession,
    access: WorkspaceAccess,
    store: GatewayStore,
    *,
    name: str,
    kind: str,
    endpoint: str,
    tool: str,
    token: SecretStr | None,
) -> WorkspaceResource:
    actor = require_owner(access)
    require_not_archived(access)
    try:
        url = httpx.URL(endpoint)
        await public_address(url)
    except (ValueError, httpx.InvalidURL, OSError, TimeoutError):
        raise AppError(422, "invalid_mcp_endpoint", "Use a public HTTPS endpoint") from None
    workspace = await db.scalar(
        select(Workspace.id)
        .where(
            Workspace.id == access.workspace.id,
            Workspace.owner_id == actor.id,
            Workspace.archived_at.is_(None),
        )
        .with_for_update()
    )
    if not workspace:
        raise AppError(409, "workspace_changed", "Reload the workspace")
    row = await insert_resource(db, workspace, name, kind, "@" + tool)
    server = WorkspaceMcpServer(owner_id=actor.id, resource_id=row.id, endpoint=str(url), tool=tool)
    db.add(server)
    if token:
        server.secret_id = uuid4().hex
        try:
            await store.write_module(server.secret_id, binding(server, row), token)
        except StoreError:
            await db.rollback()
            raise AppError(503, "gateway_store", "The key store is unavailable") from None
    await db.commit()
    return row


async def disconnect(
    db: AsyncSession, access: WorkspaceAccess, resource_id: int, store: GatewayStore
) -> None:
    access = await lock_workspace(db, access)
    require_owner(access)
    require_not_archived(access)
    pair = (
        await db.execute(
            select(WorkspaceMcpServer, WorkspaceResource)
            .join(WorkspaceResource)
            .where(
                WorkspaceResource.workspace_id == access.workspace.id,
                WorkspaceResource.id == resource_id,
            )
            .with_for_update()
        )
    ).one_or_none()
    if not pair:
        raise AppError(404, "resource_not_found", "Server not found")
    server, row = pair
    if server.secret_id:
        try:
            await store.erase(server.secret_id)
        except StoreError:
            raise AppError(503, "gateway_store", "The key store is unavailable") from None
    await db.delete(server)
    await db.flush()
    # Existing task history keeps the label. New tasks cannot select it.
    if not await db.scalar(select(TaskResource.task_id).where(TaskResource.resource_id == row.id)):
        await db.delete(row)
    await db.commit()


async def require_disconnected(db: AsyncSession, workspace_id: int) -> None:
    await db.scalar(select(Workspace.id).where(Workspace.id == workspace_id).with_for_update())
    if await db.scalar(
        select(WorkspaceMcpServer.resource_id)
        .join(WorkspaceResource)
        .where(WorkspaceResource.workspace_id == workspace_id)
    ):
        raise AppError(409, "mcp_connected", "Disconnect your MCP servers first")
