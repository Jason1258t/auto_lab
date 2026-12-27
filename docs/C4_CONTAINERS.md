# C4 Level 2: Container diagram

This diagram describes the source tree at migration 0019.
For the running release, see [deployment checks](../DEPLOY.md),
[current state](../CURRENT_STATE.md) and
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
        control["Backend control<br/>[Container: Python]<br/>Scheduling, persistence and model gateway"]
        worker["Pipeline worker · 1..N processes<br/>[Container: Python, autolab_engine]<br/>Registers, reports resources,<br/>runs steps via the model client"]
        host["Workspace cloud host<br/>Optional supervisor"]
        boxes["Isolated Docker containers<br/>MCP servers and plugin calls"]
        broker["NATS and JetStream<br/>Queues, events and private requests"]
        vault["OpenBao KV v2<br/>Model keys and MCP tokens"]
        pg[("Core database<br/>[Data store: PostgreSQL]<br/>Users, resources, task state, step states,<br/>call metadata, works, sources and quotes")]
        files[("Shared file storage<br/>[Data store: filesystem / data directory]<br/>Uploads, pipeline YAML, Markdown works,<br/>step outputs and MCP context snapshots")]
        logs[("Model log store<br/>[Data store: MongoDB]<br/>Full prompts and responses<br/>File store is an alternative")]
        search["Search service<br/>[Container: SearxNG]<br/>Default web search via JSON API"]
    end

    models["Model services<br/>[External software systems]<br/>Ollama / NVIDIA / Sybil / other providers"]
    mcp["Shared and workspace MCP services<br/>[External software systems, optional]<br/>Read-only search and context tools"]
    engines["Search engines<br/>[External software systems]"]
    pages["Source websites<br/>[External software systems]<br/>Untrusted page content"]

    user -->|Uses| ui
    ui -->|Requests and status polling · HTTP / JSON| api
    api -->|Delivers built HTML, JS and CSS · HTTP| ui
    api -->|Reads and writes · SQL| pg
    api -.->|Status and test calls · Unix socket| host
    control -.->|Bound calls · Unix socket| host
    host -->|Read active tools · SQL| pg
    host -->|Docker lifecycle and stdio| boxes
    api <-->|Dispatch, status and admin requests| broker
    worker <-->|Registration, telemetry, steps and results · WebSocket| control
    control <-->|Jobs, status, ACK and admin replies| broker
    api -.->|Write or erase| vault
    control -.->|Read bound key| vault
    control -->|Verify run and save progress · SQL| pg
    api -->|Reads and writes files| files
    control -->|Reads pipelines and uploads; writes outputs| files
    api -->|Reads call logs · MongoDB protocol| logs
    control -->|Writes and deletes call logs · MongoDB protocol| logs
    control -->|Selected model provider · HTTP / JSON| models
    worker -.->|Optional registered endpoint · HTTP / JSON| models
    control -->|Search queries · HTTP / JSON| search
    search -->|Search requests · HTTP / HTTPS| engines
    worker -->|Fetches source pages · HTTP / HTTPS| pages
    control -.->|Read-only tools · MCP over HTTPS| mcp

    classDef internal fill:#e8f1fb,stroke:#2463a0,color:#132f4c
    classDef external fill:#f2f2f2,stroke:#777,color:#222
    class ui,api,control,worker,host,boxes,broker,vault,pg,files,logs,search internal
    class user,models,mcp,engines,pages external
```

## Boundaries and runtime notes

- The frontend is a C4 container because it is a browser application.
  The server API delivers its static build; there is no separate production
  frontend server. Vite serves it during development.
- The API and control exchange deliveries through JetStream. They share
  PostgreSQL, the data directory and the selected log store. Workers have
  one outbound session each and no access to those stores.
- The worker executes engine handlers using the same model client for
  every provider. Control checks the selected provider and model, applies
  quotas and resolves credentials. Worker-side endpoints are opt-in.
- PostgreSQL is the source of truth for core data. MongoDB only stores
  full model logs. `LOG_STORE=file` replaces MongoDB with files; it is not
  an additional core database.
- SearxNG is an operator-run supporting container. A workspace can select
  an approved or owner-registered MCP search tool. Control runs declarative
  plugins in the [workspace cloud](EXTENSIONS.md#workspace-cloud). MCP context is read on first use
  and saved to the shared filesystem. These integrations are optional.
- Ollama may run on the same host, but it is a separate model service.
  Hosted model adapters exist locally; their tests use mock HTTP. This
  diagram does not claim live acceptance of hosted models or remote MCP.
- Alembic runs before API and control startup. It is a one-off maintenance
  process, omitted from the main runtime view. Docker networks, host ports
  and GPU placement belong in the deployment view in [RUNTIME.md](RUNTIME.md).

See [task delivery and gateway configuration](DISPATCH.md). Public catalog
lookups go from the API to the NVIDIA and Sybil model lists. Control sends hosted inference requests.
