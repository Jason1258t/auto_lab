# C4 Level 2: Container diagram

This diagram describes the current local source tree. It is not a report
of what is deployed on home-server. The deployed version predates the
workspace extensions. See [current state](../CURRENT_STATE.md) and
[runtime and deployment diagrams](RUNTIME.md).

A C4 container is an application or a data store. It does not have to
be a Docker container. Blue boxes belong to AutoLab. Grey boxes are
external systems or people. Dashed arrows show optional integrations.

```mermaid
flowchart TB
    user["User / reviewer / administrator<br/>[Person]<br/>Creates tasks, reviews results, manages access"]

    subgraph autolab["AutoLab — software system"]
        ui["Web application<br/>[Container: React 19, TypeScript]<br/>Workspaces, library, tasks, results and review<br/>Runs in the browser"]
        api["Backend API<br/>[Container: Python, FastAPI]<br/>Authentication, permissions, task queueing,<br/>review, publication and file delivery"]
        worker["Pipeline worker · 1..N processes<br/>[Container: Python, autolab_engine]<br/>Claims queued tasks, runs versioned steps,<br/>calls models and saves results"]
        pg[("Core database<br/>[Data store: PostgreSQL]<br/>Users, resources, task queue, step states,<br/>call metadata, works, sources and quotes")]
        files[("Shared file storage<br/>[Data store: filesystem / data directory]<br/>Uploads, pipeline YAML, Markdown works,<br/>step outputs and MCP context snapshots")]
        logs[("Model log store<br/>[Data store: MongoDB]<br/>Full prompts and responses<br/>File store is an alternative")]
        search["Search service<br/>[Container: SearxNG]<br/>Default web search via JSON API"]
    end

    models["Model services<br/>[External software systems]<br/>Ollama / OpenAI-compatible API / Anthropic"]
    mcp["Approved MCP services<br/>[External software systems, optional]<br/>Read-only search and context tools"]
    engines["Search engines<br/>[External software systems]"]
    pages["Source websites<br/>[External software systems]<br/>Untrusted page content"]

    user -->|Uses| ui
    ui -->|Requests and status polling · HTTP / JSON| api
    api -->|Delivers built HTML, JS and CSS · HTTP| ui
    api -->|Reads and writes · SQL| pg
    worker -->|Claims tasks with SKIP LOCKED; saves progress · SQL| pg
    api -->|Reads and writes files| files
    worker -->|Reads pipelines and uploads; writes outputs| files
    api -->|Reads call logs · MongoDB protocol| logs
    worker -->|Writes and deletes call logs · MongoDB protocol| logs
    worker -->|Structured model calls · HTTP / JSON| models
    worker -->|Search queries · HTTP / JSON| search
    search -->|Search requests · HTTP / HTTPS| engines
    worker -->|Fetches source pages · HTTP / HTTPS| pages
    worker -.->|Approved tools · MCP over HTTP| mcp

    classDef internal fill:#e8f1fb,stroke:#2463a0,color:#132f4c
    classDef external fill:#f2f2f2,stroke:#777,color:#222
    class ui,api,worker,pg,files,logs,search internal
    class user,models,mcp,engines,pages external
```

## Boundaries and runtime notes

- The frontend is a C4 container because it is a browser application.
  The server API delivers its static build; there is no separate production
  frontend server. Vite serves it during development.
- API and worker have no direct task-control connection. PostgreSQL holds
  the queue and execution state. Each worker runs one task at a time.
  Workers also share the same data directory and selected log store.
- `autolab_engine`, `LlmManager`, model adapters and resource bindings are
  libraries inside the worker. They belong in a level 3 component diagram.
- PostgreSQL is the source of truth for core data. MongoDB only stores
  full model logs. `LOG_STORE=file` replaces MongoDB with files; it is not
  an additional core database.
- SearxNG is an operator-run supporting container. A workspace can select
  an approved MCP search tool instead. MCP context is read on first use
  and saved to the shared filesystem. These integrations are optional.
- Ollama may run on the same host, but it is a separate model service.
  Hosted model adapters exist locally; their tests use mock HTTP. This
  diagram does not claim live acceptance of hosted models or remote MCP.
- Alembic runs before API and worker startup. It is a one-off maintenance
  process, omitted from the main runtime view. Docker networks, host ports
  and GPU placement belong in the deployment view in [RUNTIME.md](RUNTIME.md).

## Source references and known documentation drift

The boundaries were checked against `compose.server.yaml`,
`backend/autolab/api/frontend.py`, `backend/autolab/api/routers/results.py`,
`backend/autolab/logstore.py`, `backend/autolab/worker/modules.py`,
`PROJECT.md`, `ARCHITECTURE.md` and `CURRENT_STATE.md`.

The overview ASCII diagram in `ARCHITECTURE.md` still labels cloud APIs
as future work. Its model-layer list and the current source already include
OpenAI-compatible and Anthropic adapters. The diagram above follows the
current implementation while preserving the live-verification limit.
