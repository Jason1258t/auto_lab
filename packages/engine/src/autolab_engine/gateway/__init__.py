"""Adapters by name (`model_providers.adapter`)."""

from autolab_engine.gateway.base import (
    Adapter,
    GatewayError,
    GenerateRequest,
    GenerateResult,
    Message,
    RateLimited,
)
from autolab_engine.gateway.chat import ChatAdapter
from autolab_engine.gateway.ollama import OllamaAdapter

__all__ = [
    "Adapter",
    "GatewayError",
    "RateLimited",
    "GenerateRequest",
    "GenerateResult",
    "Message",
    "OllamaAdapter",
    "make_adapters",
]


def make_adapters(
    timeout_seconds: float,
    credentials: dict[str, tuple[str, str]] | None = None,
    *,
    protocols: set[str] | None = None,
) -> dict[str, Adapter]:
    factories = {
        "ollama": lambda: OllamaAdapter(timeout_seconds),
        "openai_compatible": lambda: ChatAdapter(timeout_seconds, credentials),
        "anthropic": lambda: ChatAdapter(timeout_seconds, credentials, anthropic=True),
    }
    selected = factories.keys() if protocols is None else protocols
    if missing := selected - factories.keys():
        raise ValueError(f"Unknown model API: {sorted(missing)}")
    return {name: factories[name]() for name in selected}
