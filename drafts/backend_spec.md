# Backend spec (draft)

The FastAPI backend and the worker for the MVP. Based on the author's
answers from 2026-10-06. Items marked **(proposal)** are Claude's
suggestions and are not decided yet. Open questions are at the end.

Delivery and gateway update 2026-12-26

The [extension catalog](../docs/EXTENSION_CATALOG.md) reuses the resource
and cloud server endpoints. Agent profiles are skills. Plugin presets use
manifest v1. The [lifecycle contract](../docs/TASK_LIFECYCLE.md) updates the schema to 0018.

Not in this spec: the pipeline YAML format and what each step kind
(`plan`, `search`, ...) does. That is a separate spec, written together
with the orchestrator logic.

## 1. Processes

Four entry points, one Python package (`autolab`):

| Process | What it does | State |
|---|---|---|
| `api` | FastAPI app: HTTP API for the frontend | stateless |
| `control` | orchestration, gateway limits, log cleanup | live registry |
| `worker` | engine steps, provider client, telemetry | current assignment |
| `cli` | admin commands (`create-admin`, `migrate`, ...) | none |

The API dispatches work through NATS JetStream. API and control use
PostgreSQL for state and share data files. OpenBao provides the personal
gateway secret store. The API never runs inference.
See [delivery and gateway contracts](../docs/DISPATCH.md).

## 2. Stack and tooling

| Part | Choice | Why |
|---|---|---|
| Python | 3.12+ (dev machine has 3.14) | |
| Packages | `uv` (`pyproject.toml` + `uv.lock`) | fast, one tool for venv and lock file |
| Web | FastAPI + Uvicorn | decided earlier |
| DB access | SQLAlchemy 2.0 **ORM**, async, with the `psycopg` 3 driver | the course covers ORMs; `psycopg` 3 has wheels for new Python versions |
| Migrations | Alembic | works with the ORM models |
| API schemas | Pydantic v2 | built into FastAPI |
| Config | `pydantic-settings` + `.env` | typed settings, secrets out of git |
| Passwords | `argon2-cffi` | decided: argon2 |
| JWT | `PyJWT` | small, well known |
| Mongo | `pymongo` (its async client) | log store, see section 9 |
| Lint / format | `ruff` | one tool for both |
| Tests | `pytest` + `pytest-asyncio` + `httpx` | real test Postgres, no mocks for the DB |

## 3. Project layout (proposal)

```
pyproject.toml
alembic.ini
migrations/                  # Alembic
  versions/0001_init.py      # first migration = workbench_schema.sql
backend/autolab/
  config.py                  # Settings (pydantic-settings)
  db/
    engine.py                # async engine, session factory
    models/                  # ORM models, one file per schema group
      people.py  models.py  tasks.py  results.py  audit.py  auth.py
  api/
    app.py                   # FastAPI app, routers, error handlers
    deps.py                  # current user, DB session, permission checks
    routers/                 # auth, workspaces, tasks, works, publications, admin
    schemas/                 # Pydantic request/response models
  services/                  # business rules; one transaction per action
    permissions.py           # all access rules in one place
    activity.py              # writes activity_events
  control/
    main.py                  # private backend and leadership
    scheduler.py             # worker registration and quotas
    placement.py             # admission and worker comparison
    operations.py            # operator snapshots and pause commands
    executor.py              # JetStream, claims and cleanup
    runner.py                # step state and work assembly
    llm_manager.py           # model access and accounting
    remote.py                # scoped worker requests
    sync.py                  # pipeline versions
  worker/
    main.py                  # engine and local inference
    telemetry.py             # CPU and free memory
  logstore/                  # current backend/log_store.py, moved here
  cli.py
tests/
```

Rule: routers only parse input and call a service. Services hold the
rules and the transaction. Models only describe tables.

## 4. Database layer

- **Source of truth for the DDL: the Alembic migrations** (decided
  2026-10-06). The first migration creates the schema from
  `workbench_schema.sql`. After each new migration,
  `workbench_schema.sql` is rebuilt with `pg_dump --schema-only` as a
  snapshot for the course, the DBML and the ER diagram.
- ORM models match the migrations: same names, types, CHECKs, delete
  rules and indexes.
- One `AsyncSession` per request. The service commits once at the end,
  so an action and its `activity_events` row are saved together or not
  at all **(proposal; closes the open question in `audit.md`)**.
- Delete rules stay in the DB (`ondelete=` on the FK), not in ORM
  cascades. This way the rules work the same from `psql`, DataGrip and
  the app.
- Things the backend keeps in sync (no trigger; see "Normalization" in
  `schema_design.md`):
  - `tasks.status = 'done'` ⇔ an `accepted` review.
  - `llm_calls.status = 'done'` ⇔ an `llm_responses` row.
  - Archiving a workspace deletes its `memberships`; archiving a public
    one also sets `owner_id = NULL` and revokes gateway grants. Active jobs block archive.
- Seed data (roles, providers, pipelines) moves from the SQL file into
  the first migration.

## 5. Auth

- **Sign-up is open.** `POST /auth/signup` creates `users` +
  `password_credentials` in one transaction. Email is compared without
  case (the DB already enforces this).
- **Login** by email + password → access token + refresh token.
- **Access token:** JWT, 15 min, sent in `Authorization: Bearer ...`.
  Claims: `sub` = user id, `sid` = session id, `exp`.
- **Refresh token:** random 32 bytes. Only its hash goes into
  `sessions.refresh_token_hash`. Sent as an `httpOnly`, `Secure`,
  `SameSite=Strict` cookie, scoped to `/api/v1/auth`. Lifetime 30 days
  **(proposal)**.
- **Refresh** gives a new access + refresh pair and replaces the token in
  the same `sessions` row (rotation). It also moves `expires_at` 30 days
  forward (sliding window, decided 2026-10-06): an active user never has
  to log in again.
  If an old, already replaced token is used again, the backend revokes
  that session (somebody may have stolen it). Exception (decided
  2026-10-07): the token right before the last refresh still works for
  10 seconds (`sessions.previous_token_hash`, `rotated_at`), because a
  page reload during a refresh sends it again.
- **Logout** sets `revoked_at`. "Log out everywhere" revokes all
  sessions of the user.
- **First admin:** `autolab create-admin <user_id>` inserts into
  `admins` and writes `admin_granted` to `activity_events`.
- Not in the MVP: password reset, email confirmation, OAuth
  (`BACKLOG.md`).

## 6. Permissions

All rules live in `services/permissions.py`. Routers ask it, they never
check roles themselves.

| Action | Who |
|---|---|
| See a public workspace: name, description, works (with sources and quotes) | anyone, also without login |
| See tasks, steps, reviews, LLM calls and logs | owner, members (also in a public workspace) |
| See a private workspace | owner, members; admins only by direct link (see below) |
| Add / remove members (= the `member` role) | owner |
| Leave a workspace | the member themselves (not the owner) |
| Grant / remove the `editor` role | owner |
| Grant / remove the `reviewer` role | owner, editor |
| Edit name and description, delete an empty workspace | owner |
| Un-archive a private workspace | owner |
| Create, edit, queue, cancel a task | owner, editor |
| Change a task's `reviewer_id` | owner, editor |
| Review a task | the assigned `reviewer_id`, the owner, or any member with the `editor` or `reviewer` role |
| Read a work (text, sources, quotes) | members; in a public workspace anyone, but only works of accepted (`done`) tasks |
| Publish a work | workspace owner only; the task must be `done` (accepted review); the user must own the publisher |
| Read the workspace activity log | owner, editor |
| Add / remove workspace files | owner, editor (members list and download) |
| Archive, make public | owner |
| Global activity log, models, providers, admins, worker operations | admins |

**Admins and private workspaces.** An admin can open any workspace by
its id (`GET /workspaces/{id}`). Lists and search show an admin only
public workspaces and their own ones, never other people's private
workspaces. Opening one is not written to `activity_events`.

**Who manages whom:** the owner manages all roles, editors manage
reviewers. Roles do not include each other: a person can still have
several roles in one workspace (`memberships` PK stays
`(workspace_id, user_id, role_id)`). These rules may change as the
project grows.

Roles (Discord-like, decided 2026-10-06): `member` is the base role of
every person in a workspace; `editor` and `reviewer` come on top of it.
The owner is not a role, it is `workspaces.owner_id` (and cannot also be
a member). An archived workspace is read-only. Admins open a private
workspace by direct link, read-only.

## 7. API (MVP)

All routes start with `/api/v1`. JSON in and out. Lists use
`?limit=&offset=` **(proposal)**.

Errors have one shape:
`{"error": {"code": "task_not_found", "message": "Task 42 not found"}}`.
404 is also used when a user has no access to a private workspace, so
the API does not reveal that it exists.

| Area | Routes |
|---|---|
| Auth | `POST /auth/signup`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `POST /auth/logout-all` |
| Me | `GET /me`, `PATCH /me` (display name) |
| Workspaces | `GET /workspaces` (mine + public), `POST /workspaces`, `GET /workspaces/{id}`, `PATCH /workspaces/{id}`, `POST /workspaces/{id}/archive`, `POST /workspaces/{id}/make-public`, `POST /workspaces/{id}/take` |
| Members | `GET /workspaces/{id}/members`, `POST /workspaces/{id}/members` (by username or email, with role), `DELETE /workspaces/{id}/members/{user_id}/roles/{role}` |
| Workspace cloud | `GET /workspaces/{id}/modules` returns the allowed catalog. `GET/POST /workspaces/{id}/cloud/servers` and `DELETE /workspaces/{id}/cloud/servers/{resource_id}` are owner-only. |
| Resources | `GET/POST /workspaces/{id}/resources` includes declarative plugins. Only the owner can install plugins or modules and `DELETE /workspaces/{id}/resources/{resource_id}` for unused copies. |
| Task preview | `GET /workspaces/{workspace_id}/pipelines/{pipeline_id}/inputs` shows editors the latest version's input names, limits, step IDs and compatible workspace resource IDs. Preview and create accept `pipeline_version_id` to detect a changed version. |
| Tasks | `GET /workspaces/{id}/tasks`, `POST /workspaces/{id}/tasks`, `GET /tasks/{id}` (with the pipeline `plan` and the steps, each named by `step_id` / `kind`), `PATCH /tasks/{id}` (only `draft`), `POST /tasks/{id}/queue`, `POST /tasks/{id}/cancel`, `DELETE /tasks/{id}` |
| Calls | `GET /tasks/{id}/calls` (metadata + `error`), `GET /calls/{id}/log` (full prompt and output from the log store) |
| Reviews | `GET /tasks/{id}/reviews`, `POST /tasks/{id}/reviews` requires `revision` |
| Works | `GET /tasks/{id}/work` (summary, text, sources, quotes), `GET /workspaces/{id}/works` |
| Publishers | `GET /publishers/mine`, `POST /publishers`, `GET /publishers/{id}` |
| Comparison | `GET /comparisons?left=publication:1&right=work:2` accepts work, publication or saved snapshot references. The number in `snapshot:3` identifies the derived task. Both sides require read access. |
| Research tree | `GET /lineage/{source}` accepts work, publication or workspace references. Returns visible nodes with parent links, focus and a truncation flag. |
| Reproduction | `GET /methods/{source}`, `PUT /tasks/{id}/share-input`, optional `source` on input preview and `origin` on task creation |
| Forks | `POST /workspaces/{id}/fork`, `POST /publications/{id}/fork`, `GET /workspaces/{id}/snapshot`. See [visibility and follow-up rules](../docs/REPRODUCTION.md). |
| Publications | `GET /publications` (q, publisher_id, evidence, sort), `GET /publications/{id}`, `POST /publications`, `PUT/DELETE /publications/{id}/rating` |
| Library | `GET /library` and `GET /community` filter by q and kind. `GET /community/{release_id}` returns a specific release to a signed-in reader. |
| Activity | `GET /workspaces/{id}/activity`, `GET /admin/activity` |
| Files | `GET /workspaces/{id}/files`, `POST /workspaces/{id}/files` (multipart: `file`, optional `original_path`), `GET /workspaces/{id}/files/{file_id}/download`, `DELETE /workspaces/{id}/files/{file_id}` |
| Catalog | `GET /models`, `GET /pipelines` (newest versions) |
| Worker operations | `GET /admin/operations`, `PUT /admin/workers/{pool}/{worker_id}` |
| Admin | `POST/PATCH /admin/models`, `POST/PATCH /admin/model-providers`, `POST/DELETE /admin/admins/{user_id}`, `DELETE /admin/publications/{id}` |

Progress in the UI: the frontend polls `GET /tasks/{id}` every few
seconds. SSE (live push) comes later.

## 8. Worker

The API provisions durable consumers and repairs missed dispatches.
Control syncs pipeline versions and assigns one job per live worker.
It uses free memory, CPU load, pool capacity and gateway limits.
Workers report resources and execute steps on a private WebSocket.
The task ID, pool, status and previous start must match. Recovery only
repairs runs without a live task guard. The original SQL claim helper
remains in database demo tests.

[Worker operations](../docs/DISPATCH.md#worker-operations) uses private
NATS request/reply. Only admins can read the snapshots and pause or
resume assignments. A running task keeps its lease. The queue uses the
current comparison and running tasks show the original selection.

**Running steps:** the orchestrator creates `task_steps` rows and sends
each request to the LLM manager. What each step does: separate spec.

**Cancel:** the API sets `tasks.status = 'cancelled'`. The same transaction
resets running steps and cancels outstanding calls. Control checks
the run every second and closes an interrupted worker conversation.

**LLM manager:** control checks the shared gateway window on every attempt.
For each call: insert the `llm_calls` row (gets the id) → write the
request to the log store → call the gateway → insert `llm_responses` and set
the call to `done` in one transaction → append the response to the log store.
A log write failure after commit leaves the call completed. On error: `failed` with a short, safe `error` message; the
full error goes to the system log with `call_id`.

**Gateway:** `generate(model, messages, schema=None) -> result`
(`ARCHITECTURE.md`). The adapter is chosen by
`model_providers.adapter`. Control calls the selected provider by default.
Worker-side endpoints require an explicit provider ID and matching API. The adapter maps the
provider's finish reason to `stop` / `length` / `other`.

**Log cleanup:** every few minutes, read `log_deletions`, delete those
logs from the log store, then delete the rows.

## 9. Log store

- Interface: `LogStore` (`backend/log_store.py` now). It must become
  **async**, because the worker is async.
- Two backends, chosen by config `LOG_STORE=mongo|file`:
  - `mongo`: MongoDB, one document per call, `_id` = `llm_calls.id`.
    This is the main backend (MongoDB is also part of the course).
  - `file`: JSON files in `data/logs/`, for tests and simple local runs.
- Postgres stays the only place for core data. Mongo holds only the
  full prompt and output, which can be rebuilt as "missing" without
  breaking anything.

## 10. Config (`.env`)

| Variable | Example |
|---|---|
| `DATABASE_URL` | `postgresql+psycopg://autolab:...@localhost/autolab` |
| `JWT_SECRET` | random, at least 32 bytes |
| `ACCESS_TOKEN_MINUTES` | `15` |
| `REFRESH_TOKEN_DAYS` | `30` |
| `LOG_STORE` | `mongo` or `file` |
| `MONGO_URL` | `mongodb://localhost:27017` |
| `DATA_DIR` | `data` |
| `PIPELINES_DIR` | `pipelines` |
| `CORS_ORIGINS` | `http://localhost:5173` (Vite dev server) |

`.env.example` is in git, `.env` is not (already in `.gitignore`).

## 11. Logging (system logs)

As decided in `audit.md`: Python `logging`, one JSON object per line,
a new file every day, a separate errors file. Each line has `task_id`,
`call_id` or `user_id` where it exists.

## 12. Tests

- A separate test database, created from the migrations at the start
  of the test run. Each test runs inside a transaction that is rolled
  back.
- First tests: auth flow, the permission table (one test per row),
  taking a task with `SKIP LOCKED` (two workers, one task), and cancel.
- LLM calls in tests use a fake gateway adapter, never a real model.

## 13. Build order (proposal)

For the next engine change, follow the [pipeline review](../docs/PIPELINE_REVIEW.md).
Validate input bindings first, then test the worker and task form with fake tools.

1. ~~`pyproject.toml`, config, ORM models, Alembic `0001_init`~~ Done
   (PR #1).
2. ~~Auth + `create-admin`~~ Done (PR #2).
3. ~~Simple CI (GitHub Actions)~~ Done (PR #3).
4. ~~Workspaces, members, permissions + `activity_events`~~ Done (PR #4).
5. ~~Tasks API (no worker yet: `queue` only sets the status)~~ Done
   (PR #5), with the catalog (`/models`, `/pipelines`) and admin routes.
6. Worker, in two parts:
   - 6a. ~~Frame~~ Done (PR #8): start and recovery, pipeline sync,
     taking tasks (`SKIP LOCKED`), LLM manager with the Ollama adapter,
     async log store (MongoDB in Docker), generic LLM step (template,
     schema, attempts, `for_each`), kind `plan`, cancel, log cleanup.
   - 6b. ~~Research kinds~~ Done (PR #9): `search` (SearxNG), `fetch`
     (public addresses only), `summarize` (quote check), `verify`,
     `synthesize`, `write`, and assembling the work with `work_sources`
     and `quotes`.
7. Results, in two parts:
   - 7a. ~~Reviews, revise, works and calls endpoints~~ Done (PR #13).
   - 7b. ~~Publishers and publications~~ Done (PR #14).
8. The task form can preview the inputs of the latest pipeline before
   saving a draft. The preview shares the name and length checks used
   when saving. It does not allocate a task or call any tools.
9. Science Room is the public name. Topic covers use existing titles
   and descriptions in the browser. The publication schema stays the same.

10. JetStream pools, task events and the operator queue monitor.
11. Account gateways, workspace grants and external key storage (0015).
12. Private control, registered workers, live telemetry and resource-aware scheduling.
13. Workspace provider selection before model selection. Require both IDs
    when creating a task or changing its model. Register provider capabilities
    in protocol v2 and select placement independently of API format.
14. Admin worker controls, queue and gateway counters, and task placement
    explanations. No new migration.

15. Workspace cloud, MCP registrations and scoped plugin manifests (0016).
16. Owner-managed Python and prepared Docker tools via the private cloud host (0017).

17. Task revisions, evidence and operation times (0018–0019).
18. Search before pagination, reader ratings, linked community copies
    and instruction-only agent profiles (0020).

## Open questions

None for now. Decided on 2026-10-06: migrations are the DDL source of
truth; public workspaces show only works to non-members; admin views
are not logged; owner and editors can change the reviewer.
