#!/usr/bin/env bash
# Local development only. Build two trusted images and start one cloud host.
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ ! "${1:-}" =~ ^[1-9][0-9]*(,[1-9][0-9]*)*$ ]]; then
    echo 'Usage: scripts/cloud-dev.sh 7,12   (workspace IDs)' >&2
    exit 2
fi
export CLOUD_SOCKET="${CLOUD_SOCKET:-$PWD/.cloud/host.sock}"
export CLOUD_INSTANCE="${CLOUD_INSTANCE:-autolab_dev}"
mkdir -p "$(dirname "$CLOUD_SOCKET")"
if [[ -z "${CLOUD_DATABASE_URL:-}" ]]; then
    CLOUD_DATABASE_URL=$(uv run python -c 'from autolab.config import get_settings; print(get_settings().database_url)')
    export CLOUD_DATABASE_URL
fi
docker build --provenance=false --network=none -t autolab-cloud:local docker/cloud
docker build --provenance=false --network=none -f docker/cloud/Dockerfile.example -t autolab-cloud-example:local docker/cloud
python_id=$(docker image inspect autolab-cloud:local --format '{{.Id}}')
example_id=$(docker image inspect autolab-cloud-example:local --format '{{.Id}}')
export CLOUD_IMAGES="[
  {\"name\":\"Python 3.13\",\"image_id\":\"$python_id\",\"kind\":\"python\",\"workspaces\":[$1]},
  {\"name\":\"Uppercase\",\"image_id\":\"$example_id\",\"kind\":\"plugin\",\"workspaces\":[$1]}
]"
echo "API and Control need CLOUD_SOCKET=$CLOUD_SOCKET"
exec uv run autolab-cloud
