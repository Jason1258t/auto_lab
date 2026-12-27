#!/usr/bin/env bash
# Test the two policies with an isolated in-memory OpenBao. No operator credentials.
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
tmp=$(mktemp -d)
container=''
cleanup() {
  if [[ -n "$container" ]]; then docker rm -f "$container" >/dev/null; fi
  rm -rf "$tmp"
}
trap cleanup EXIT
container=$(docker run --rm -d -p 127.0.0.1::8200 \
  -e BAO_DEV_ROOT_TOKEN_ID="$(openssl rand -hex 32)" \
  openbao/openbao:2.4 server -dev -dev-listen-address=0.0.0.0:8200)
for n in {1..30}; do
  if docker exec "$container" bao status -address=http://127.0.0.1:8200 >/dev/null 2>&1; then
    break
  fi
  sleep 1
done
for role in api control; do
  docker exec -i "$container" sh -ec '
    export BAO_ADDR=http://127.0.0.1:8200 BAO_TOKEN="$BAO_DEV_ROOT_TOKEN_ID"
    bao policy write "$1" - >&2
    bao token create -ttl=5m -policy="$1" -field=token
  ' sh "$role" <"docker/openbao/$role.hcl" >"$tmp/$role"
done
uv run --offline python - "$tmp" "http://$(docker port "$container" 8200)" <<'PY'
import asyncio
import sys
from pathlib import Path
from uuid import uuid4

from pydantic import SecretStr

from autolab.config import Settings
from autolab.db.models import ModelProvider
from autolab.gateway_store import GatewayStore, StoreError


def store(role):
    return GatewayStore(Settings(
        _env_file=None, database_url="unused", gateway_store_url=sys.argv[2],
        gateway_token_file=str(Path(sys.argv[1]) / role),
    ))


async def denied(operation):
    try:
        await operation
    except StoreError:
        return
    raise AssertionError("Unexpected access")


async def check():
    api, control = store("api"), store("control")
    provider = ModelProvider(id=5, base_url="https://models.test/v1",
                             adapter="openai_compatible", secret_id=uuid4().hex)
    key = SecretStr(uuid4().hex)
    await api.write(provider, 3, key)
    assert await control.read(provider, 3) == key.get_secret_value()
    await denied(api.read(provider, 3))
    await denied(control.write(provider, 3, key))
    await denied(control.erase(provider.secret_id))
    await denied(control.read(provider, 4))
    provider.base_url = "https://other.test/v1"
    await denied(control.read(provider, 3))
    provider.base_url = "https://models.test/v1"
    await api.erase(provider.secret_id)
    await denied(control.read(provider, 3))
    ref = uuid4().hex
    binding = dict(workspace_id=7, resource_id=9, owner_id=3, endpoint="https://tools.test/mcp",
                   tool="papers.search", kind="mcp_search")
    await api.write_module(ref, binding, key)
    assert await control.read_module(ref, binding) == key
    await denied(api.read_module(ref, binding))
    await denied(control.write_module(ref, binding, key))
    for field in binding:
        await denied(control.read_module(ref, {**binding, field: "another"}))
    await api.erase(ref)
    await denied(control.read_module(ref, binding))
    print("PASS: OpenBao role separation, gateway and MCP bindings, key erasure")


asyncio.run(check())
PY
