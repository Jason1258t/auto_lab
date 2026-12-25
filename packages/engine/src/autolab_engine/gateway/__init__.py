"""Adapters by name (`model_providers.adapter`)."""

from autolab_engine.gateway.base import (
    Adapter,
    GatewayError,
    GenerateRequest,
    GenerateResult,
    Message,
)
from autolab_engine.gateway.chat import ChatAdapter
from autolab_engine.gateway.ollama import OllamaAdapter

__all__ = [
    "Adapter",
    "GatewayError",
    "GenerateRequest",
    "GenerateResult",
    "Message",
    "OllamaAdapter",
    "make_adapters",
]


def make_adapters(
    timeout_seconds: float, credentials: dict[str, tuple[str, str]] | None = None
) -> dict[str, Adapter]:
    return {
        "ollama": OllamaAdapter(timeout_seconds),
        "openai_compatible": ChatAdapter(timeout_seconds, credentials),
        "anthropic": ChatAdapter(timeout_seconds, credentials, anthropic=True),
    }
