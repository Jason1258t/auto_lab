# Architecture

This file describes how Science Room is built: the data model, the pipeline
design, and the planned system layout. See `PROJECT.md` for what the
project is and why. See `CURRENT_STATE.md` for what actually exists right
now versus what is only designed.

## System overview

Science Room orchestrates model workflows in workspaces. Users define the
steps. A worker executes one task at a time. Control pulls jobs from NATS
JetStream and assigns them to registered workers. Agents are a possible future kind of
step. See [extensions and permissions](docs/EXTENSIONS.md).

1. **Model layer** — adapters for Ollama, OpenAI-compatible Chat
   Completions and Anthropic Messages.
2. **Orchestrator** — a Python service that runs tasks through a pipeline
   of small, structured steps, logs everything, and writes results.
3. **Web app** — FastAPI backend + Vite/React frontend. Lets a user
   create tasks, watch progress, inspect logs and sources, and review /
   correct finished work.

```mermaid
flowchart LR
  UI["Workspace / provider then model"] --> API["FastAPI"]
  A["Admin / worker operations"] --> API
  API <-->|Dispatch and admin requests| J["NATS and JetStream"]
  J <--> C["Control / scheduling and persistence"]
  C <-->|Steps and results| W["Engine worker"]
  W -->|Bound model request| G["Control / model gateway"]
  G --> O["Ollama"]
  G --> N["NVIDIA"]
  G --> S["Sybil"]
  G --> X["Other providers"]
  G -.->|Personal keys| V["OpenBao"]
  API --> D["PostgreSQL"]
  C --> D
```

The diagram shows the default call path. The model gateway runs inside
control. The worker uses one model client for every provider. Workers
have no storage credentials. See [delivery and gateway contracts](docs/DISPATCH.md)
for optional worker-side endpoints and resource checks. Admins can pause
assignments and inspect queues through the same NATS server. Control
saves pause choices in the data directory. Live queue checks and recorded
worker comparisons use the same scheduler.
The pipeline engine (file format,
step kinds, model gateway, web search and download) is its own package,
`packages/engine` (`autolab_engine`), without a database; the worker is
a layer over it. Local Compose runs dependencies. On the server, Compose
also runs the API, control, worker and migrations. See [runtime diagrams](docs/RUNTIME.md).

## Lifecycle

The [task lifecycle](docs/TASK_LIFECYCLE.md) defines approval, recovery,
retention and transfer. Workspace changes lock the workspace before the
task and reload permissions. Archive waits for the owner to resolve active
jobs. Releasing a public workspace ends personal gateway grants. Control
commits each immutable revision with its evidence and reviewable state.
A review names the revision that the person read. A task guard protects
runs and deferred file cleanup. Model concurrency applies per call.

## Data model

Alembic migrations in `migrations/` define the schema. After each change,
compare `workbench_schema.sql` with `pg_dump --schema-only` and update
`workbench_schema.dbml` and `er_diagram.md`.

Naming: tables are `snake_case` and plural. A table's own key is `id`.
A link to another table is `<entity>_id` (`user_id`, `workspace_id`).

### Draft and operation state

A draft can replace its resource IDs under the workspace and task locks.
The server checks them against the exact saved pipeline version. Saving
a new draft still requires the latest version. See [the task contract](docs/TASK_LIFECYCLE.md).
`tasks.queued_at` marks the latest queue entry. The owner sees
`last_attempt_at` and `last_response_at` on a registered MCP connection.
Control records a structured MCP response before pipeline-specific output
checks. There are no synthetic calls to test the connection.

### Entity groups

| # | Group | Tables | Status |
|---|---|---|---|
| 1 | People and access | `users`, `workspaces`, `roles`, `memberships`, `workspace_files` | 0021 |
| 2 | Model catalog | `model_providers`, `models`, `capabilities`, `model_capabilities` | done |
| 3 | Tasks | `pipelines`, `pipeline_versions`, `tasks`, `task_steps`, `llm_calls`, `llm_responses`, `log_deletions`, `task_file_deletions` | 0019 |
| 4 | Results and evidence | `works`, `work_revisions`, `work_sources`, `quotes`, `task_reviews`, `publishers`, `publications`, `publication_ratings`, `task_origins`, `publication_forks` | 0022 |
| 5 | Audit and logging | `activity_events` (system logs live in files) | done |
| 6 | Auth | `password_credentials`, `user_identities`, `auth_providers`, `admins`, `sessions` | done |
| 7 | Workspace resources | `workspace_resources`, `task_resources` | 0021 |
| 8 | Sharing | `library_items`, `community_packages`, `community_releases`, `package_stars` | 0020 |
| 9 | Personal gateways | `account_gateways`, `workspace_gateways` | 0015 |
| 10 | Workspace cloud | `workspace_mcp_servers`, plugin kind on `workspace_resources` | 0019 |
| 11 | Workspace containers | `workspace_containers` | 0017 |

### Key design decisions

- **Research families (0022).** A new article fork records one
  `publication_forks` row with the workspace as its key. Deleting either
  endpoint deletes only this link. Existing snapshots remain independent.
  The tree follows these links, workspace parents and accepted task
  origins. Filter every step by visibility before limiting results.
  An article and its accepted work represent one result. A comparison
  reads the two reports, their evidence and available aggregates without
  running a model. A private article exposes no task or usage details.
- **Reproduction and follow-ups (0021).** A public work can provide its
  method. A publication from a private workspace provides only the
  published result. A reader can save it and choose a new question, model
  and pipeline. Private teams may repeat their own work in place.
  [Research reuse](docs/REPRODUCTION.md) covers the data boundary.
- **Fork lifetime.** A fork is a new private workspace. A snapshot file
  contains the accepted public reports and their evidence or one saved
  publication. It is an independent reference, with no inherited review,
  task, membership or tool access. Deleting the parent clears the optional
  workspace link. Deleting a source clears its task origin link. The
  result digest remains with the new task until that task is deleted.
- **Publication discovery.** PostgreSQL filters public metadata and the
  latest published evidence before pagination. Markdown stays on disk.
  The public read model omits the workspace and account identities.
  Reader ratings use one row per publication and account. A score is
  1 through 5. Removing either parent removes the rating. The publisher
  owner cannot vote. Reader votes never change a review or task status.
- **Adaptations.** Personal and community copies can reference a specific
  source release. Withdrawal clears the reference with SET NULL. Copies
  keep their own text. The link records attribution supplied by a user.
  Agent profiles are instruction text installed as skills. They grant
  no credentials, tools or execution privileges.

- **Package identity.** One package per author, kind and original name.
  Public title and description are editable. Each release belongs to one
  package. A star is a unique (package_id, user_id) pair, independent of
  revision. See [community controls](docs/EXTENSIONS.md#community-packages-and-stars).
- **Separate scopes.** Private revisions, community snapshots and workspace
  installations have independent lifetimes. Public release requires an
  explicit owner action. A finished work uses the older publications flow.
- **Workspace isolation.** Two composite foreign keys on task_resources
  share workspace_id. Both parents must belong to that workspace. A
  resource cannot be removed while a task references it. This repeats
  the workspace ID to enforce a cross-table invariant at the database.


- **Assignment idea.** A link to a person (workspace owner, task creator,
  reviewer) is optional and nullable (`ON DELETE SET NULL`). Deleting a
  user never deletes work; it only removes the link. A workspace without
  an owner is a "free" project that someone else can take later.
- **Roles are a table, many roles per person.** `memberships` has the
  primary key `(workspace_id, user_id, role_id)`. The owner is not a
  role: it is `workspaces.owner_id`.
- **A workspace is a lab.** It holds many tasks, each task produces one
  work. Visibility (`private` / `public`, public forever) is separate
  from archiving. See `drafts/workspaces.md`.
- **Things that are in use are not deleted.** A workspace with tasks can
  only be archived (`archived_at`); `tasks.workspace_id` is
  `ON DELETE RESTRICT`, so Postgres blocks the delete. A model is never
  deleted, only marked `available = false`.
- **One model from one provider = one `models` row.** `llama3.1:8b` on
  Ollama and on a cloud provider are two rows. `(provider_id, name)` is
  unique. Providers are rows in `model_providers` (an admin can add one
  if its adapter exists in code).
- **No secrets in the database.** `model_providers.secret_id` references
  OpenBao for personal gateways and control configuration for global
  providers. An account gateway stays private if its owner is deleted.
  A workspace grant authorizes use without exposing the key.
- **Local models cost nothing per token.** `models.cost_per_1m_input` /
  `cost_per_1m_output` are nullable for exactly this reason. Don't make
  them `NOT NULL` when adding cloud providers later.
- **Capabilities without ratings.** A shared `capabilities` catalog,
  linked to models as `strength` or `weakness`. No numeric scores.
- **One task, one model** (`tasks.model_id`, required). A per-step model
  override is an open question (it would be defined in the pipeline file).
- **Provenance is mandatory, not optional.** A claim is only meaningful
  together with its evidence (source + exact quote). This is the feature
  that distinguishes Science Room from a plain summarizer. Don't design a path
  that skips it. Tables: `works` → `work_revisions` → `work_sources` → `quotes` (claim +
  exact quote).

## Workspace cloud

The [cloud](docs/EXTENSIONS.md#workspace-cloud) is a logical set of
workspace tools, services and grants. Control runs local plugins and
calls remote services. The same worker pool serves multiple workspaces.
A plugin is an immutable resource with a versioned JSON manifest. It
derives a single Format 2 context value from the task input. The existing
task links and input limits still apply.

Operators manage shared tools through the control catalog. Owner-supplied
MCP tools use a one-to-one connection row keyed by the resource ID. Its
workspace follows from the resource. The resource stores an `@` tool label
instead of a catalog alias. Only the connection stores its endpoint and
an optional OpenBao reference. The owner FK uses SET NULL and control
requires a matching live owner. RESTRICT prevents implicit connection
deletion before secret cleanup. A public archive releases ownership, so
the owner disconnects custom servers first. Disconnecting preserves
referenced resources for history and removes them from new task choices.

Hosted MCP servers and v2 plugins use [workspace containers](docs/CLOUD.md).
Each deployment extends one immutable resource. Its workspace and kind follow
from the resource. Hosted MCP content starts with `!` and stores a tool name.
Plugins store the input contract in JSON. Only the deployment stores the
pinned local image ID and optional Python source. NULL source selects a
prepared image. Deleting the resource cascades to its deployment. A task
still restricts resource deletion. The owner FK uses SET NULL. Archive stops
all deployments and public release clears their owner binding.

The enabled flag and start generation are durable. The supervisor reports
observed state through a Unix socket. A ready generation must match for new
task bindings. The supervisor checks live ownership before every call.
It runs MCP over container stdio and starts a fresh container per plugin call.
Only the trusted supervisor can control the dedicated Docker engine.

## Task types and pipelines

A **pipeline is the task type**. There is no separate `task_types` table.

- A pipeline is a YAML file that lists its steps in order. Step kinds:
  `plan`, `search`, `fetch`, `summarize`, `synthesize`, `write`, `verify`.
  We use YAML with our own rules on top, not a custom syntax, so no
  parser has to be written. The exact rules will be defined together
  with the orchestrator.
- `pipelines` stores the name and description (`research`, ...).
- `pipeline_versions` stores fixed snapshots of the file, Android-style:
  `version_name` (`1.0.1`, for people) and `version_code` (integer, for
  sorting). Each row has `file_path` and `file_hash` (sha256). A version
  file must never change after it is saved; the hash lets the
  orchestrator detect a changed file and refuse to run it.
- A task points to one `pipeline_version_id`. New tasks use the newest
  version (highest `version_code`). Old tasks always know exactly which
  steps they ran, even after the pipeline is edited.
- `task_steps` stores only runtime data per step: `step_index`, status,
  a short summary from the model, and start/finish times. What each step
  does is in the pipeline file.

[Format 2](docs/PIPELINE_REVIEW.md) adds step-level bindings. The task
pins a pipeline version and workspace resource IDs. Control validates
module permissions and resolves context on first use. Older YAML files
retain the original behavior.

Pipelines (rows in `pipelines`; a pipeline without a file cannot be used yet):

| Pipeline | Steps used | Notes |
|---|---|---|
| `research` | plan, search, fetch, summarize, verify, synthesize, write | Full pipeline (`pipelines/research/`, latest local version 2.0.0; `drafts/pipeline_spec.md`). |
| `opinion_survey` | plan, search, fetch, summarize, synthesize, verify | Output must be framed as "what sources say", not as a fact about public opinion. |
| `study_notes` | plan, search, fetch, summarize, write, verify | Search is optional; can run from user-provided material only. |
| `creative_writing` | plan, write | No search, no verification: nothing to verify against. |
| `deep_research` | plan, plan_each, search, fetch, summarize, gaps (×2), verify, group, write, abstract | Long research in 3 rounds: sub-questions; each round searches only for what is still missing and skips pages already found; one section per sub-question (`pipelines/deep_research/`, 25-40 min on a 3B model). Added 2026-10-07. Since 1.3.0 (2026-10-09) also subplan, write_parts, compose (intro, section openings, conclusion) and assemble: sections with headings, 1-3 parts each, several paragraphs per part. |
| `code` | plan, code_write, code_check, code_fix | One small program; static checks only (syntax, ruff), the code is never run. Added 2026-10-07. |
| `python_cli` | plan, code_write, code_check, code_fix, plan (review, usage) | A Python CLI in several files: requirements, test plan, design, files, two check-and-fix rounds, a self-review and usage notes. Static checks only. Added 2026-10-07. |
| `search_plan` | plan, compose, assemble | Draft queries and inclusion criteria for manual review. No external search or fetch. |
| `refactor` | plan, code_write, code_check, code_fix, code_review | Analyze one Python file from task.input, plan and apply changes, check statically, repair, recheck and compare with the original. No execution. |
| `rofl_article` | plan, search (optional), fetch, summarize (optional), plan, compose (intro), compose (per section), compose (ending), assemble, abstract | A short funny article from any prompt; tone from the prompt. Searches only when the event needs it; the joke keeps a grain of truth, there is no fact check and no real quotes (`evidence: none`). `pipelines/rofl_article/`. Added 2026-10-12. |

Adding a new task type means adding a new pipeline (a row in `pipelines`
and its first version file). The orchestrator should not need code
changes for a pipeline made of existing step kinds.

Task status: `draft`, `queued`, `running`, `in_review`, `done`,
`failed`, `cancelled`. A rejected review sends the task back to `queued` with extra
`revise` steps (`task_steps.review_id`). Step
status: `pending`, `running`, `done`. On failure the task becomes `failed`.
The step summary records the reason.

## Orchestrator design constraints

The current test server has a small GPU. Operator capacity determines
worker count. Local hardware does not limit the choice of provider.

- **Parallel tasks, ordered steps.** Control enforces pool, resource and
  gateway limits. It checks each delivery against the queued run.
  A transaction-scoped advisory lock protects the running
  task during recovery. See [pool limits](docs/EXTENSIONS.md#worker-pool).
- **Every step is a small, structured request.** E.g. "summarize this one
  source into bullet points, return JSON matching this schema" — not
  "read all 12 sources and write the final report" in one call. Small
  local models are weak at long, open-ended, multi-part instructions.
- **Verification checks quotes, not truth.** Small models are weak at
  general fact-checking but workable at "does this quoted passage support
  this claim?" — so every claim is required to carry an exact quote
  (see `quotes`), and verification is scoped to checking that
  link, not judging the claim in the abstract.
- **Validate structured output.** Send a JSON schema when the protocol
  supports it. Validate the result for every provider.

## Model gateway

The workspace selects a provider and then one of its available models.
The task request includes both IDs. The server verifies the pair and
stores the model FK. The provider follows from the model. Provider ID
also determines the quota and pool. The protocol is a separate choice.
NVIDIA and Sybil can share an API format while keeping different keys,
models and limits. A worker needs no GPU for a remote provider.
All model calls go through a gateway interface, roughly:

```
generate(model_name, messages, schema=None) -> result
```

The adapter is selected by `model_providers.adapter`. The catalog can
hold many endpoints using the same protocol. Control resolves secrets
by reference after checking access to the selected gateway. New protocols need an adapter and a schema constraint update.
The default search service is SearxNG. Selected workspace MCP modules
replace search or supply reference context. The engine receives a search
callable and text. It has no dependency on the MCP SDK.

## File storage

Structured data lives in PostgreSQL. Everything else lives on disk:

```
data/
  works/by-task/<task_id>/<revision>-<uuid>.md  # work_revisions.file_path
  works/<year>/<month>/<task_id>.md             # legacy revision 1 only
  logs/<call_id>.json                 # full prompt/response of one LLM call (FileLogStore)
  workspaces/<id>/files/<id>_<name>   # user files, rows in workspace_files
  tasks/<task_id>/<index>_<step>.json # step outputs while a task runs (pipeline_spec.md)

pipelines/<pipeline_name>/<version_name>.yaml   # pipeline versions, in the repo (git)
```

Built-in pipelines live in Git. Admin uploads live in
`data/pipelines/<name>/<version>.yaml` by default. Both use
`pipeline_versions.file_path`. Back up uploads with the other files.

`llm_calls` stores call metadata (model, step, timing) and
`llm_responses` stores tokens. The full prompt/response lives in a log
store, keyed by `llm_calls.id` (`backend/autolab/logstore.py`): MongoDB
(decided; `LOG_STORE=mongo`), or files for tests. See
`drafts/llm_manager.md`.

Fetched page text is kept only inside the step output files of a task
(`data/tasks/<task_id>/`) and deleted when the task is done or cancelled.

## Explicitly out of scope for now

- A second database for core data — flexible fields are handled with
  `jsonb` columns in Postgres instead.
  (One exception, decided: MongoDB holds the full LLM prompts and
  answers, `drafts/llm_manager.md`.)
- Object storage (MinIO, S3) — plain files on disk are enough at this
  scale.
- Cloud GPU provisioning (Terraform/Ansible, renting servers) and
  monetization/billing.

These may become relevant later but are deliberately postponed; see
`PROJECT.md`.
