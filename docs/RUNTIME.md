# AutoLab runtime and test boundaries

For the application and data-store boundaries, see the
[C4 level 2 container diagram](C4_CONTAINERS.md).

The first diagram shows the test server at migration 0019 after enabling workspace tools.
The source diagrams also show optional services. See [schema and decisions](../ARCHITECTURE.md),
[image inventory](IMAGES.md) and [proposals](IMPROVEMENTS.md).

## Deployment on home-server · 28 December 2026

```mermaid
flowchart LR
  browser["Browser via Tailscale"] -->|HTTPS 10443| proxy
  subgraph host["home-server (Ubuntu)"]
    proxy["TLS proxy"] -->|loopback 18087| api
    subgraph compose["AutoLab Compose"]
      migrate["Alembic"] -->|must finish| api["FastAPI + React build"]
      migrate -->|must finish| control["Control"]
      api <-->|dispatch and status| nats["NATS JetStream"]
      control <-->|jobs and events| nats
      worker["Worker local / pool default"] <-->|outbound WebSocket| control
      api -->|read logs| mongo["MongoDB 8.2"]
      control -->|write and delete logs| mongo
      control --> search["SearxNG"]
      api <-->|Unix socket| cloud["Workspace supervisor"]
      control <-->|Unix socket| cloud
    end
    api -->|write and erase| bao["OpenBao / private TLS / Raft"]
    control -->|read| bao
    cloud -->|limited SELECT| pg
    cloud -->|private socket| vm["KVM guest / dedicated Docker / offline tools"]
    api --> pg["PostgreSQL 16 / external network"]
    control --> pg
    control -->|host gateway| ollama["Ollama on host"]
    api --> disk["Shared /app/data"]
    control --> disk
  end
  search --> engines["Search engines"]
  control --> external["Personal providers and HTTPS MCP"]
  worker --> pages["Untrusted source pages"]
```

The worker has one read-only registration secret and the execution network.
Control handles Ollama requests and default search. It reads a personal key
or MCP token when it needs to make the request. The API can replace or
remove a key. The worker has no access to the store or the container host.
Only the supervisor talks to the guest Docker engine. The reviewed images
support Python, a prepared plugin and a prepared MCP context server.

Use [the redirect](http://home-server:8000) on Tailscale and
`ssh master@home-server`. The proxy listens on the Tailscale addresses.
Use HTTPS directly for API clients. See [deployment](../DEPLOY.md).

The web build and Python code ship together. This keeps the API and
client on one origin. It also makes a UI change rebuild the shared image.
The API accepts requests while the worker waits for a small local model.
See [JetStream setup](DISPATCH.md) for the dispatch and recovery rules.

## Source boundaries

```mermaid
flowchart TD
  react["React 19 / TypeScript / Vite"] -->|OpenAPI types| routes["FastAPI routers"]
  routes --> svc["services / permissions and transactions"]
  svc --> sql["SQLAlchemy / psycopg / PostgreSQL"]
  runner["Control / TaskRunner"] --> sql
  routes -->|Dispatch committed tasks| bus["NATS JetStream"]
  runner <-->|Pull jobs, publish status| bus
  routes <-->|Admin and module catalog requests| bus
  bus <-->|Worker pause and diagnostics| monitor["Control / scheduler"]
  monitor --> runner
  routes -->|Write and revoke keys| vault["OpenBao"]
  manager -->|Resolve personal key| vault
  runner <-->|Private WebSocket| engine["Worker / autolab_engine"]
  engine -->|Model request over WebSocket| manager["Control / LlmManager"]
  manager --> sql
  manager --> logs["LogStore / Mongo or files"]
  manager -->|Model gateway| model["Selected provider / Ollama, NVIDIA, Sybil or another API"]
  engine -.->|Optional registered endpoint| model
  runner -->|selected resources| modules["Workspace cloud / skills, context and plugins"]
  routes -.->|Unix socket| host["Optional cloud host"]
  modules -.->|Unix socket| host
  host -->|Read active tools| sql
  host -->|Docker and stdio| boxes["Workspace MCP and plugin containers"]
  modules -->|Read bound token| vault
  modules -->|Streamable HTTP| tools["Approved and owner-registered MCP tools"]
  engine -->|Services| web["HTTP client and DNS resolver"]
  runner --> assembly["assemble_work / DB and files"]
  assembly -->|build_work| engine
```

Arrows show calls. The engine defines the model interface. It does not
import the worker. The API uses generated types on the client
(`cd frontend && npm run api:types` after a contract change).
React Query stores server state. i18next owns copy. Tailwind and the
shared UI components use theme tokens. Imports go down from app to pages,
widgets, features, entities and shared code.

## A research task

```mermaid
sequenceDiagram
  participant U as Editor
  participant A as API
  participant D as PostgreSQL
  participant J as JetStream
  participant W as Control
  participant E as Registered worker
  participant R as Reviewer
  U->>A: Choose provider, then model, create and queue task
  A->>D: Save model and pipeline version
  A->>J: Publish queued task to provider pool
  E->>W: Register and send telemetry
  W->>J: Pull one job
  J-->>W: Deliver task ID and run
  W->>D: Verify run, reserve capacity and claim
  D-->>W: Commit running status
  loop Steps in pinned YAML
    W->>E: Inputs and previous outputs
    E-->>W: Structured output or error
    W->>D: Record step state and call metadata
  end
  W->>W: Write Markdown on shared disk
  W->>D: Save work, sources and quotes
  W->>J: Publish status and acknowledge job
  R->>A: Review result
  alt Rejected
    A->>D: Record feedback for revision
    A->>J: Dispatch next run
  else Accepted
    A->>D: Mark done
    U->>A: Owner may publish separately
  end
```

For cited facts, follow `works → work_revisions → work_sources → quotes`. Each quote row
contains the claim and source text. This does not prove that every
sentence in generated prose has support. Check uncited sentences during
review. Treat fetched text as data. Keep model steps small and structured.

## What can be replaced today

| Boundary | Production wiring | Test or alternate environment | Limit |
|---|---|---|---|
| UI → API | `frontend/src/shared/api` | MSW routes in `frontend/src/test/server.ts` | Does not run the real API |
| API → DB | `api/app.py`, `api/deps.py` | Override `get_session` as in `tests/conftest.py` | Use real PostgreSQL for triggers, enums and locking |
| Worker → engine | `worker/main.py` calls `run_bound_step` | Run `packages/engine/tests` without DB | Backend still owns persistence and recovery |
| Model | `gateway/make_adapters` via LlmManager | Inject `tests/fakes.py` FakeAdapter | Ollama, compatible chat and Anthropic. A new protocol needs an adapter |
| Search and fetch | `Services` in `autolab_engine/run.py` | Inject HTTP transport and resolver together | Default SearxNG or a workspace MCP search tool |
| Call bodies | `make_log_store` in `backend/autolab/logstore.py` | LOG_STORE=file or mongo | Both processes need the same store. Switching does not copy old logs |
| Results and uploads | Paths from Settings | Temporary DATA_DIR and UPLOADED_PIPELINES_DIR | Direct Path calls tie both processes to a shared filesystem |

## Moving to another machine

1. For a local demo use [LOCAL_DEMO.md](LOCAL_DEMO.md). Local Compose
   supplies PostgreSQL 17 on 5433, MongoDB on 27017, NATS on 4222 and search on 8888.
   Run the API and Vite on the host. A mock test does not start a mock
   worker for browser tasks.
2. For a server, provision the external PostgreSQL network or change
   `compose.server.yaml` to match it. Set DATABASE_URL, JWT_SECRET,
   COOKIE_SECURE and CORS_ORIGINS for the actual origin and transport.
   Use container DNS for MONGO_URL and SEARXNG_URL. Check the provider
   base URL from control or the assigned worker for worker endpoints. Loopback inside a container is that container.
3. Keep the same mounted paths and ownership (UID 1000). Restore PostgreSQL,
   data including uploaded YAML, and the selected log store together.
   A PostgreSQL 17 dump needs a restore test before targeting 16.
4. Run migrations before API, control and workers. Use the same version on every
   worker. See [pool and connection requirements](EXTENSIONS.md).
5. Check login, task claim, search, one model response, a quote linked to
   its source, revision, acceptance and a log read. Check the public feed
   separately. HTTP 200 on the home page covers only delivery of the UI.

Run `uv run pytest packages/engine/tests` for the isolated engine and
`cd frontend && npm test` for UI tests. For integration tests use a
disposable TEST_DATABASE_URL. The fixture drops the public schema.
