# Local demonstration without the server

For the current local source, migrate through 0019 before syncing 19
built-in YAML files across seven runnable pipelines. Use [the database
demo](database/README.md) for a disposable database. See [Format 2](PIPELINE_REVIEW.md)
for resource selection. A local Ollama installation is optional if a
configured remote provider is reachable.

## Historical baseline

Checked on 2026-11-27, source commit `81284d9`, on the current Apple Silicon
Mac. The app and databases run locally. Real model generation still needs
local Ollama and a downloaded model. A browser demo with a mock model is
not implemented; the existing integration tests provide a working mock
research and review cycle in the terminal.

## What was checked

| Check | Result |
| --- | --- |
| Docker Compose configuration | Valid; Docker Desktop started |
| PostgreSQL 17 and MongoDB 8.2 | Healthy; MongoDB ping passed |
| Local development database | Updated from 0008 to 0009; all 12 YAML versions synced without running tasks |
| Python suite with local test database | 165 passed |
| Frontend production build and tests | Build passed; 56 tests passed |
| Pipeline validation | All 12 YAML files passed |
| API and built frontend | Started on 127.0.0.1:8010; HTML, JS and CSS returned 200 |
| Catalog and authentication boundary | Models and pipelines returned 200; anonymous /me returned 401 |
| SearxNG container | Started; external search not verified |
| Ollama | Not installed; nothing listening on 11434 |

The checks used cached dependencies (`uv run --offline`) and existing
Docker images. Wi-Fi was not disabled. No browser interaction, full app
Docker image build, real local inference or external search was verified.
The API smoke-check process was stopped after verification.

## Pick the demonstration mode

| Mode | What it shows | Preparation |
| --- | --- | --- |
| Local UI | Accounts, workspaces, files, existing tasks, results and logs | Local databases and saved demo content |
| Mock integration tests | Real worker and API services, evidence links, rejection, revision and acceptance | Local PostgreSQL test DB; no model or web service |
| Local Ollama with `code` | Live task progression, model calls, static checks, result and review | Ollama plus a model downloaded before leaving |
| `research` with real sources | Search, downloaded pages, exact quotes and a report | Working internet even with local Ollama |

For a reliable offline presentation, prepare the UI and an existing
research result in advance. Use `code` for a live model run if the laptop
can run a small model. Keep the mock tests as a fallback. A queued task
does not progress without a worker. A fake model alone would not make
research offline: search, page downloads and DNS must also be replaced.

## Prepare while internet is available

Run commands from the repository root. Keep the existing `.env`; do not
overwrite it. On a new checkout, copy `.env.example` to `.env` once, then
set these values:

```dotenv
DATABASE_URL=postgresql+psycopg://autolab:autolab@localhost:5433/autolab
TEST_DATABASE_URL=postgresql+psycopg://autolab:autolab@localhost:5433/autolab_test
JWT_SECRET=<generate a random secret of at least 32 characters>
COOKIE_SECURE=false
LOG_STORE=mongo
MONGO_URL=mongodb://localhost:27017
MONGO_DB=autolab
SEARXNG_URL=http://localhost:8888
DATA_DIR=data
PIPELINES_DIR=pipelines
```

Use `COOKIE_SECURE=false` only for this local HTTP demonstration. API and
control must use the same database, data directory and log store.

```bash
uv sync --locked
npm --prefix frontend ci
npm --prefix frontend run build
docker compose pull postgres mongo nats searxng
docker compose up -d --wait postgres mongo nats
uv run alembic upgrade head
```

Generate a JWT secret with
`uv run python -c 'import secrets; print(secrets.token_urlsafe(48))'`.
Complete dependency installation and image downloads on the actual
demonstration device. A different CPU architecture needs its own images
and Python environment.

`compose.yaml` contains infrastructure only. `compose.server.yaml` is not
a standalone laptop stack: it expects the server's external Postgres
network and host Ollama. Use the local commands below.

### Register pipeline versions without running queued tasks

Migration seed data creates pipeline names. Control normally registers
their YAML versions at startup. For a UI-only demo, sync them explicitly:

```bash
uv run --offline python - <<'PY'
import asyncio
from pathlib import Path
from autolab.config import get_settings
from autolab.db.engine import make_engine, make_session_factory
from autolab.control.sync import sync_pipelines

async def main():
    settings = get_settings()
    engine = make_engine(settings.database_url)
    try:
        async with make_session_factory(engine)() as db:
            print(await sync_pipelines(db, Path(settings.pipelines_dir)))
    finally:
        await engine.dispose()

asyncio.run(main())
PY
```

Create or verify a local user through Sign up. The credentials mentioned
in `DEVELOPMENT.md` are not created by migrations. Obtain the user's real
ID from the signup response or local DB, then run
`uv run --offline autolab create-admin <user_id>` if Admin is needed.
Create a workspace. Add a model through Admin before creating a task.

### Optional real local model

Install Ollama before leaving, start its local service, then:

```bash
ollama pull qwen2.5:3b
ollama list
curl --fail http://localhost:11434/api/tags
```

In Admin, use provider `ollama`, model name `qwen2.5:3b`, context length
8192 and size class `small`. Check that both the provider URL and any
model URL override point to `http://localhost:11434`, not the home server.
The URL is stored in the catalog, not an `OLLAMA_URL` app setting.
Model speed and memory use on this laptop are not yet measured.

## Start at the venue

Start Docker Desktop, then:

```bash
docker compose up -d --wait --pull never postgres mongo nats
uv run --offline alembic upgrade head
uv run --offline uvicorn autolab.api.app:app --host 127.0.0.1 --port 8000
```

Open `http://localhost:8000`. The API serves `frontend/dist`; there is no
need for Vite or npm at the venue. Use the same hostname throughout login
and refresh. If 8000 is busy, choose 8010 and use it consistently.
`/openapi.json` is local; Swagger UI at `/docs` uses CDN assets by default
and may not render offline.

For real model generation, start Ollama, [create the registration file](DISPATCH.md#configure-and-inspect-a-pool)
and run each command in its own terminal.

```bash
uv run --offline autolab-control
WORKER_ID=local WORKER_TOKEN_FILE="$HOME/.config/autolab/workers/default/local" uv run --offline autolab-worker
```

Control recovers interrupted tasks and takes queued tasks. Check the
local queue before starting it. SearxNG is unnecessary for `code`; start
it with `docker compose up -d --pull never searxng` only for web research.

### Mock run without Ollama or external web

The following command was verified as part of the passing Python suite:

```bash
TEST_DATABASE_URL=postgresql+psycopg://autolab:autolab@localhost:5433/autolab_test \
uv run --offline pytest -v \
  tests/test_research.py::test_research_pipeline \
  tests/test_reviews.py::test_reject_revise_accept \
  tests/test_reviews.py::test_work_visibility \
  tests/test_reviews.py::test_calls_and_logs
```

Important: pytest drops and recreates the `public` schema of
`TEST_DATABASE_URL`. Use only the disposable `autolab_test` database.
The tests create temporary outputs and roll back their rows; they do not
populate the browser demo database. Their API client runs in process.

The mock research scenario uses `research/1.0.0.yaml`, not the latest
research version. It removes an invented quote, keeps a real quote from
a fixture, marks an unsupported sentence, and stores linked evidence.
The review scenario rejects a result, reruns the required steps and
accepts it. Model replies, web responses and DNS are all substituted.
Logs use temporary files; these tests do not require MongoDB or SearxNG.

## A short presentation

1. Explain the purpose: structured LLM work with evidence and human review.
2. Open a workspace, show members and roles, upload a small local file.
   Upload storage works; this does not mean every pipeline reads files.
3. Open a prepared research result: steps, call prompt/answer, source,
   exact quote and review history. Clicking the external source needs
   internet; the stored quote and result do not.
4. With local Ollama, create a `code` task: “Write one Python file using
   only the standard library. Convert Celsius to Fahrenheit from one CLI
   argument. Include short usage notes.” Queue it and show its steps.
   The code pipeline checks generated files statically. Owner-managed containers run separately.
5. Review the result; accept it or reject it with a short comment.
6. If there is no local model, run the four mock tests and explain which
   boundaries are simulated. Use the UI for saved content.

Before leaving, disable Wi-Fi and repeat login, browser reload, result
opening and the selected live scenario. Reboot once and repeat startup
without downloads. This rehearsal is still required.

## Stack and architecture

```text
Browser -> API -> PostgreSQL <- Control <- outbound WebSocket from worker (engine)
           API -> JetStream  -> Control -> model gateway -> provider
           API -> MongoDB    <- Control -> SearxNG -> public web
           API -> data/      <- Control
Worker -> public source pages and optional local model endpoint
```

- Python, FastAPI, SQLAlchemy and Alembic implement the API and services.
  The current environment/image uses Python 3.13; project metadata allows
  Python 3.12 or newer. Run Python through `uv run`.
- PostgreSQL is the core store. Local Compose uses 17, port 5433.
  MongoDB 8.2 stores full LLM prompts and responses, port 27017.
- React 19, TypeScript 5.9 and Vite provide the frontend. React Router,
  TanStack Query, i18next, Tailwind and shadcn/ui support it. Fonts ship in
  the built assets and do not require a font CDN.
- The API publishes to local JetStream. Control pulls jobs, checks each
  run in PostgreSQL and assigns steps to a connected worker. Workers
  have no database connection. Personal gateways also need OpenBao.
  The engine package has no database dependency.
- Pipeline YAML files are immutable versions, checked by SHA-256. Each
  LLM step is a small structured request. Review can queue revision steps.
- Research evidence is stored as `works -> work_revisions -> work_sources -> quotes`.
  Verification asks whether a quote supports a claim. `code` explicitly
  declares `evidence: none`; it does not produce research claims.
- Works, uploads and temporary step outputs live in `data/`. Full logs
  are in MongoDB in the normal app setup; a file store exists for tests.

## Where to find things

| Path | Purpose |
| --- | --- |
| `PROJECT.md`, `ARCHITECTURE.md`, `CURRENT_STATE.md` | Purpose, decisions, actual state and next work |
| `DEVELOPMENT.md`, `DEPLOY.md` | Local development and server deployment |
| `compose.yaml`, `compose.server.yaml`, `Dockerfile` | Runtime services and frontend/API image |
| `backend/autolab/config.py` | Environment variables and defaults |
| `backend/autolab/api/` | Routes, request/response schemas, frontend serving |
| `backend/autolab/services/permissions.py` | Access rules |
| `backend/autolab/services/` | Business rules and transactions |
| `backend/autolab/db/models/` | SQLAlchemy models |
| `migrations/versions/` | Schema source of truth; current head 0019 |
| `workbench_schema.sql`, `workbench_schema.dbml`, `er_diagram.md` | Schema snapshots and diagram |
| `backend/autolab/control/` | Queue, runner, model manager, recovery, assembly |
| `backend/autolab/worker/` | Registration, telemetry, step execution and model client |
| `packages/engine/src/autolab_engine/` | Pipeline parser, step kinds, gateway, web fetch, budgets |
| `pipelines/` | Versioned runnable YAML scenarios |
| `frontend/src/` | app -> pages -> widgets -> features -> entities -> shared |
| `frontend/README.md` | Frontend import, API type, translation and theme rules |
| `tests/fakes.py`, `tests/test_research.py`, `tests/test_reviews.py` | Mock model, mock web, evidence and review tests |
| `docs/USER_GUIDE.md`, `docs/TRY_IT.md` | Product guide and a longer demonstration tour |
| `docs/PIPELINES.md`, `docs/STEP_KINDS.md`, `drafts/` | Pipeline reference and design reasoning |

See [runtime diagrams](RUNTIME.md) for the current model adapter, log
store and test boundaries. Alembic migrations define the schema.

## Stop and preserve the demonstration

Stop API/control/worker with Ctrl+C. `docker compose stop` preserves containers
and volumes. Do not use `docker compose down -v`: it deletes the databases.
Postgres, Mongo logs and `data/` must all travel together if moving the
demo to a different machine. A Git checkout alone does not contain them.

With API, control and worker stopped, a local backup can be made as follows:

```bash
mkdir -p data/demo-backup
docker compose exec -T postgres pg_dump -U autolab -d autolab \
  > data/demo-backup/autolab.sql
docker compose exec -T mongo mongodump --db autolab --archive \
  > data/demo-backup/autolab-mongo.archive
```

Also copy `data/` (works, uploads, uploaded pipelines) to the backup
device. Keep configuration/secrets private. Backup restoration on a
second device has not been verified in this session.

## If something fails

| Symptom | Check |
| --- | --- |
| Docker socket error | Start Docker Desktop; run `docker info` |
| API refuses startup | JWT secret length, DB URL, migration head |
| `/` is 404 | Build `frontend/dist` in advance; run from repository root |
| Task form has no usable pipeline | Sync YAML versions; migrations only seed names |
| Model list is empty | Create a model through Admin; pulling Ollama alone does not add a DB row |
| Task remains queued | Check `uv run autolab workers` and `uv run autolab queues` |
| Model call fails | Ollama running, exact model tag downloaded, catalog URL is local |
| Research fails offline | Expected: local SearxNG still needs external search engines and pages |
| Login is lost after reload | Use one hostname; check local cookie setting and API port |
| Result or full log is missing | Matching `data/`, MongoDB and Postgres data must be present |

## Remaining work for a fully mocked browser demo

Add an explicit development-only entry point that supplies fixture LLM,
HTTP and DNS implementations to `Worker`, seeds a clearly marked local
demo workspace, and fixes the supported pipeline version. Keep the real
runner, call logging, evidence validation and review services. Do not add
a new provider adapter or schema just for this. No such runtime mode was
added in this documentation and readiness session.
