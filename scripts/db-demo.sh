#!/usr/bin/env bash
# One disposable server. No project volumes, production URLs or model calls.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
container=''
cleanup() {
  if [[ -n "$container" ]]; then docker rm -f "$container" >/dev/null; fi
  rm -rf "$tmp"
}
trap cleanup EXIT
password=$(openssl rand -hex 18)
container=$(docker run --rm -d -e POSTGRES_PASSWORD="$password" -e POSTGRES_DB=demo \
  -p 127.0.0.1::5432 postgres:17-alpine)
for n in {1..60}; do
  if docker exec "$container" pg_isready -q -h 127.0.0.1 -U postgres; then break; fi
  sleep 1
done
docker exec "$container" pg_isready -h 127.0.0.1 -U postgres
export DATABASE_URL="postgresql+psycopg://postgres:$password@$(docker port "$container" 5432)/demo"
uv run --offline alembic upgrade head
docker exec "$container" createdb -U postgres snapshot
psql_demo() {
  docker exec -i "$container" psql -X -U postgres -d "$1" -v ON_ERROR_STOP=1 -P pager=off "${@:2}"
}
psql_demo snapshot -q <workbench_schema.sql
for db in demo snapshot; do
  docker exec "$container" pg_dump -U postgres -d "$db" --schema-only \
    --no-owner --no-privileges --exclude-table=public.alembic_version |
    sed -E 's/^[[:space:]]+//; /^\\(un)?restrict /d' >"$tmp/$db.sql"
  for table in roles model_providers capabilities pipelines auth_providers; do
    psql_demo "$db" -Atc "SELECT row_to_json(t) FROM $table t ORDER BY id" >>"$tmp/$db.seed"
  done
done
diff -u "$tmp/demo.sql" "$tmp/snapshot.sql"
diff -u "$tmp/demo.seed" "$tmp/snapshot.seed"
echo 'PASS: Alembic and SQL snapshot agree on schema and seed rows.'
uv run --offline python scripts/check_db_diagrams.py
psql_demo demo <docs/database/demo.sql
echo '8. Two concurrent sessions and SKIP LOCKED'
docker exec "$container" createdb -U postgres autolab_test
export TEST_DATABASE_URL="${DATABASE_URL%/demo}/autolab_test"
uv run --offline pytest -q tests/test_migrations.py tests/test_worker.py::test_two_workers_never_take_the_same_task tests/test_worker.py::test_two_live_workers_share_queue_and_survive_peer_start
