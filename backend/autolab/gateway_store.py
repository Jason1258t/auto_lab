"""OpenBao KV v2. The API can write and erase. Only control can read."""

import re
from pathlib import Path

import httpx
from pydantic import SecretStr

from autolab.config import Settings
from autolab.db.models import ModelProvider


class StoreError(Exception):
    """Do not propagate request headers, keys or provider responses."""


class GatewayStore:
    def __init__(self, settings: Settings, transport: httpx.AsyncBaseTransport | None = None):
        self.settings = settings
        self.transport = transport

    def _configuration(self) -> tuple[httpx.URL, str]:
        token_file = self.settings.gateway_token_file
        if not token_file:
            raise StoreError()
        try:
            root = httpx.URL(self.settings.gateway_store_url or "")
            if (
                not root.host
                or root.userinfo
                or root.query
                or root.fragment
                or root.path != "/"
                or not (
                    root.scheme == "https"
                    or (root.scheme == "http" and root.host in {"127.0.0.1", "::1"})
                )
            ):
                raise StoreError()
            token = Path(token_file).read_text().strip()
            if not token:
                raise StoreError()
            return root, token
        except (httpx.InvalidURL, ValueError, OSError):
            raise StoreError() from None

    def configured(self) -> bool:
        try:
            self._configuration()
            return True
        except StoreError:
            return False

    async def _request(self, method: str, ref: str | None, body: dict | None = None):
        if not ref or not re.fullmatch("[a-f0-9]{32}", ref):
            raise StoreError()
        try:
            root, token = self._configuration()
            section = "metadata" if method == "DELETE" else "data"
            url = root.join(f"/v1/secret/{section}/autolab/{ref}")
            async with httpx.AsyncClient(
                timeout=5, transport=self.transport, trust_env=False
            ) as client:
                response = await client.request(
                    method, url, headers={"X-Vault-Token": token}, json=body
                )
                response.raise_for_status()
                if method == "GET":
                    return response.json()["data"]["data"]
        except (httpx.HTTPError, httpx.InvalidURL, ValueError, OSError, TypeError, KeyError):
            raise StoreError() from None

    @staticmethod
    def _binding(provider: ModelProvider, owner_id: int) -> dict:
        return dict(
            owner_id=owner_id,
            provider_id=provider.id,
            root=provider.base_url,
            adapter=provider.adapter,
        )

    async def write(self, provider: ModelProvider, owner_id: int, key: SecretStr) -> None:
        data = self._binding(provider, owner_id)
        data["key"] = key.get_secret_value()
        await self._request("POST", provider.secret_id, {"data": data})

    async def read(self, provider: ModelProvider, owner_id: int) -> str:
        data = await self._request("GET", provider.secret_id)
        if not isinstance(data, dict):
            raise StoreError()
        key = data.pop("key", None)
        if data != self._binding(provider, owner_id) or not isinstance(key, str) or not key:
            raise StoreError()
        return key

    async def erase(self, ref: str) -> None:
        await self._request("DELETE", ref)

    async def write_module(self, ref: str, binding: dict, token: SecretStr) -> None:
        await self._request("POST", ref, {"data": {**binding, "token": token.get_secret_value()}})

    async def read_module(self, ref: str, binding: dict) -> SecretStr:
        data = await self._request("GET", ref)
        if not isinstance(data, dict):
            raise StoreError()
        token = data.pop("token", None)
        if data != binding or not isinstance(token, str) or not token:
            raise StoreError()
        return SecretStr(token)
