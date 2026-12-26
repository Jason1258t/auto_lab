"""Non-streaming chat endpoints. Credentials are bound to an exact API root."""

import json
from collections.abc import Mapping
from datetime import UTC, datetime
from email.utils import parsedate_to_datetime
from typing import Any

import httpx

from autolab_engine.enums import FinishReason
from autolab_engine.gateway.base import GatewayError, GenerateRequest, GenerateResult


class RateLimited(GatewayError):
    def __init__(self, header: str):
        super().__init__("provider HTTP 429")
        try:
            delay = (
                int(header)
                if header.isdecimal()
                else (parsedate_to_datetime(header) - datetime.now(UTC)).total_seconds()
            )
        except (ValueError, TypeError, OverflowError):
            delay = 60
        self.retry_after = max(1, min(86400, delay))


class ChatAdapter:
    def __init__(
        self,
        timeout_seconds: float,
        credentials: Mapping[str, tuple[str, str]] | None = None,
        *,
        anthropic: bool = False,
        transport: httpx.AsyncBaseTransport | None = None,
    ):
        self.timeout = timeout_seconds
        self.credentials = credentials or {}
        self.anthropic = anthropic
        self.transport = transport

    async def generate(self, request: GenerateRequest) -> GenerateResult:
        root = (request.base_url or "").rstrip("/")
        try:
            url = httpx.URL(root)
        except httpx.InvalidURL:
            raise GatewayError("invalid provider URL") from None
        if (
            url.scheme not in ("http", "https")
            or not url.host
            or url.userinfo
            or url.query
            or url.fragment
        ):
            raise GatewayError("set a provider API root without credentials or query parameters")
        headers = {}
        if request.secret_id:
            entry = self.credentials.get(request.secret_id)
            if not entry or entry[0].rstrip("/") != root or url.scheme != "https" or not entry[1]:
                raise GatewayError("missing credential or wrong HTTPS endpoint")
            if self.anthropic:
                headers["x-api-key"] = entry[1]
            else:
                headers["Authorization"] = f"Bearer {entry[1]}"
        body: dict[str, Any] = {
            "model": request.model,
            "messages": [{"role": m.role, "content": m.content} for m in request.messages],
            **{k: v for k, v in request.params.items() if k in ("temperature", "max_tokens")},
        }
        if self.anthropic:
            path = "/messages"
            headers["anthropic-version"] = "2023-06-01"
            body.setdefault("max_tokens", 1024)
            system = [m.content for m in request.messages if m.role == "system"]
            if system:
                body["system"] = "\n".join(system)
                body["messages"] = [m for m in body["messages"] if m["role"] != "system"]
        else:
            path = "/chat/completions"
        # Keep schema validation in the engine. Provider-specific strict schema
        # subsets reject some valid pipeline schemas (e.g. optional properties).
        if request.schema is not None:
            hint = "Return only JSON matching this schema: " + json.dumps(request.schema)
            body["messages"].append({"role": "user", "content": hint})
        timeout = min(request.timeout_seconds or self.timeout, self.timeout)
        try:
            async with httpx.AsyncClient(timeout=timeout, transport=self.transport) as client:
                response = await client.post(root + path, headers=headers, json=body)
                response.raise_for_status()
                data = response.json()
            usage = data.get("usage") or {}
            if self.anthropic:
                answer = "".join(b["text"] for b in data["content"] if b["type"] == "text")
                reason = data.get("stop_reason")
                tokens = usage.get("input_tokens"), usage.get("output_tokens")
            else:
                choice = data["choices"][0]
                answer = choice["message"]["content"]
                reason = choice.get("finish_reason")
                tokens = usage.get("prompt_tokens"), usage.get("completion_tokens")
            if (
                not isinstance(answer, str)
                or not answer
                or any(n is not None and (type(n) is not int or n < 0) for n in tokens)
            ):
                raise ValueError
            finish = {
                "stop": FinishReason.STOP,
                "end_turn": FinishReason.STOP,
                "max_tokens": FinishReason.LENGTH,
                "length": FinishReason.LENGTH,
            }
            return GenerateResult(answer, *tokens, finish.get(reason, FinishReason.OTHER), data)
        except httpx.HTTPStatusError as exc:
            if exc.response.status_code == 429:
                raise RateLimited(exc.response.headers.get("retry-after", "")) from None
            raise GatewayError(f"provider HTTP {exc.response.status_code}") from None
        except (httpx.HTTPError, ValueError, TypeError, KeyError, IndexError, AttributeError):
            raise GatewayError("provider unavailable or invalid response") from None
