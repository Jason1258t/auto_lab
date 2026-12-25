import json

import httpx
import pytest

from autolab_engine.enums import FinishReason
from autolab_engine.gateway import GatewayError, GenerateRequest, Message, make_adapters
from autolab_engine.gateway.chat import ChatAdapter


@pytest.mark.parametrize("anthropic", [True, False])
async def test_chat_protocol(anthropic):
    root = "https://provider.test/v1"

    def respond(request):
        body = json.loads(request.content)
        assert "context_length" not in body
        assert body["max_tokens"] == 55
        assert "schema" in body["messages"][-1]["content"]
        if anthropic:
            assert request.headers["x-api-key"] == "private"
            assert request.url.path == "/v1/messages" and body["system"] == "rules"
            return httpx.Response(
                200,
                json={
                    "content": [{"type": "text", "text": "{}"}],
                    "stop_reason": "end_turn",
                    "usage": {"input_tokens": 10, "output_tokens": 2},
                },
            )
        assert request.headers["Authorization"] == "Bearer private"
        assert request.url.path == "/v1/chat/completions"
        return httpx.Response(
            200,
            json={
                "choices": [{"message": {"content": "{}"}, "finish_reason": "stop"}],
                "usage": {"prompt_tokens": 10, "completion_tokens": 2},
            },
        )

    adapter = ChatAdapter(
        10, {"ref": (root, "private")}, anthropic=anthropic, transport=httpx.MockTransport(respond)
    )
    req = GenerateRequest(
        "model",
        root,
        [Message("system", "rules"), Message("user", "task")],
        schema={"type": "object"},
        params={"max_tokens": 55, "context_length": 4096},
        secret_id="ref",
    )
    assert "ref" not in str(req.as_log())
    result = await adapter.generate(req)
    assert (result.text, result.input_tokens, result.output_tokens, result.finish_reason) == (
        "{}",
        10,
        2,
        FinishReason.STOP,
    )


async def test_no_credential_forwarding():
    adapter = make_adapters(10, {"ref": ("https://good.test", "secret")})["openai_compatible"]
    with pytest.raises(GatewayError, match="credential"):
        await adapter.generate(GenerateRequest("m", "https://other.test", [], secret_id="ref"))
