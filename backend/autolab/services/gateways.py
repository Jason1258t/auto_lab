"""Owner-managed endpoints. Grant use of a model without sharing its key."""

from uuid import uuid4

import httpx
from pydantic import SecretStr
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from autolab.config import Settings
from autolab.db.models import AccountGateway, Model, ModelProvider, WorkspaceGateway
from autolab.errors import AppError
from autolab.gateway_store import GatewayStore, StoreError

NVIDIA = "https://integrate.api.nvidia.com/v1"
SYBIL = "https://api.hub.sybil.com/v1"


def endpoints(settings: Settings) -> dict[str, tuple[str, str]]:
    roots = {
        **settings.gateway_endpoints,
        "NVIDIA": ("openai_compatible", NVIDIA),
        "Sybil": ("openai_compatible", SYBIL),
        "OpenAI": ("openai_compatible", "https://api.openai.com/v1"),
        "Anthropic": ("anthropic", "https://api.anthropic.com/v1"),
    }
    for _, root in roots.values():
        url = httpx.URL(root)
        if url.scheme != "https" or not url.host or url.userinfo or url.query or url.fragment:
            raise ValueError("Gateway roots must use HTTPS without credentials or queries")
    return roots


def visible_provider(workspace_id: int | None):
    """A missing owner never turns an account gateway into a public provider."""
    public = ~Model.provider_id.in_(select(AccountGateway.provider_id))
    if workspace_id is None:
        return public
    shared = (
        select(WorkspaceGateway.provider_id)
        .join(AccountGateway)
        .join(ModelProvider)
        .where(
            WorkspaceGateway.workspace_id == workspace_id,
            AccountGateway.owner_id.is_not(None),
            ModelProvider.secret_id.is_not(None),
        )
    )
    return public | Model.provider_id.in_(shared)


async def owned(db: AsyncSession, user_id: int, provider_id: int) -> ModelProvider:
    row = await db.scalar(
        select(ModelProvider)
        .join(AccountGateway)
        .where(ModelProvider.id == provider_id, AccountGateway.owner_id == user_id)
        .with_for_update()
    )
    if not row:
        raise AppError(404, "gateway_not_found", "Gateway not found")
    return row


async def save_key(
    db: AsyncSession, store: GatewayStore, provider: ModelProvider, owner: int, key: SecretStr
) -> None:
    if not provider.secret_id:
        provider.secret_id = uuid4().hex
    try:
        await store.write(provider, owner, key)
    except StoreError:
        await db.rollback()
        raise AppError(503, "gateway_store", "The key store is unavailable") from None
    await db.commit()


async def create(
    db: AsyncSession, settings: Settings, owner: int, name: str, endpoint: str, key: SecretStr
) -> int:
    target = endpoints(settings).get(endpoint)
    if not target:
        raise AppError(422, "unknown_endpoint", "Select an approved endpoint")
    adapter, url = target
    provider = ModelProvider(name=f"personal-{uuid4().hex}", adapter=adapter, base_url=url)
    db.add(provider)
    await db.flush()
    db.add(AccountGateway(provider_id=provider.id, owner_id=owner, name=name))
    try:
        await db.flush()
    except IntegrityError:
        await db.rollback()
        raise AppError(409, "gateway_exists", "Choose another gateway name") from None
    await save_key(db, GatewayStore(settings), provider, owner, key)
    return provider.id


async def revoke(db: AsyncSession, store: GatewayStore, provider: ModelProvider) -> None:
    if provider.secret_id:
        try:
            await store.erase(provider.secret_id)
        except StoreError:
            raise AppError(503, "gateway_store", "The key store is unavailable") from None
        provider.secret_id = None
    await db.execute(delete(WorkspaceGateway).where(WorkspaceGateway.provider_id == provider.id))
    await db.commit()


async def public_models(root: str) -> list[tuple[str, int | None]]:
    """Only these public catalogs support discovery. No credential or inference request."""
    if root not in (NVIDIA, SYBIL):
        return []
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            response = await client.get(root + "/models")
            response.raise_for_status()
            rows = response.json()["data"]
            if not isinstance(rows, list):
                raise ValueError
            result = []
            for item in rows[:2000]:
                name = item.get("id")
                context = item.get("context_length")
                if isinstance(name, str) and 0 < len(name) <= 200:
                    result.append(
                        (name, context if type(context) is int and 0 < context < 2**31 else None)
                    )
            return result
    except (httpx.HTTPError, KeyError, TypeError, AttributeError, ValueError):
        raise AppError(502, "gateway_catalog", "Catalog unavailable. Enter a model ID.") from None
