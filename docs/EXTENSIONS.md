# Workspaces, community and execution

These instructions apply after migrations 0010 through 0014 and the
matching API, worker and frontend update. See [deployment checks](../DEPLOY.md).

## Three explicit scopes

| Scope | Who can see it | What changes it |
|---|---|---|
| Personal | The account owner | Save a private revision. A different user cannot publish it by ID. |
| Workspace | People with inside access, even if the workspace itself is public | An editor adds a copy of a skill or context. Only an owner connects a module. |
| Community | Signed-in users of this installation | An author previews and publishes a revision. Only that author can withdraw it. |

## Community packages and stars

Click the star to bookmark a package. Click it again to remove your star.
Authors can star their own packages. The count is public to signed-in users.
Only your own selection is returned to you. Use **Starred** to see saved
packages and **Most stars** to rank them by count, then by release ID.
Click an author or enter part of their username or display name in search.

The package ID survives changes to the public title and description.
Use **Edit package** on your own community card. To change the content,
choose **New private revision**, keep the original name and kind, and
publish the higher revision from Personal. Its author, kind and original
name identify the package. A different original name creates a separate
package. The highest published revision is shown. Withdrawing it restores
the previous release if one exists. If none remain, the package is hidden.
Its stars are retained for republication under the same identity.

No workspace becomes public when its owner shares an item. Community
releases and private versions are separate records. Withdrawal cannot
recall copies. Deleting the account cascades to its personal items,
community packages and stars. Installed resources belong to the workspace.

```mermaid
flowchart LR
  P["Personal revision"] -->|preview and publish| C["Community snapshot"]
  C -->|save a private copy| P
  P -->|explicit install| W["Workspace copy"]
  C -->|explicit install| W
  W -->|select for one task| T["Task resources"]
  T --> R["Worker"]
  R --> G["Model gateway"]
  R --> S["Default search or approved MCP tool"]
```

Open **Library → Personal → New private item**. Save a name and a positive
revision number. A new revision keeps the previous one. For a module use
a tool name such as `docs.search`. Never paste a token, private URL or
sensitive data into a library item. Free text can contain confidential
details. Review every field before sharing.

Open the item and choose a workspace. The copy is visible under **Library
→ Workspace**. On a new task expand **Workspace resources**. Pick up to
12 items, including at most one search module. Inspect the content before
running. [Format 2](PIPELINE_REVIEW.md) checks names and types at task creation.
Only declared steps receive selected items. Legacy releases append all
selected text to each templated model prompt. Neither format renders
templates inside attached text.
Text can consume the model's context window. Prompts can be logged and
sent to the chosen provider. A workspace copy is independent of its author.

Pipelines have a separate path. The library validates YAML and supports
download. Check templates, destinations and costs before an administrator
uses the existing pipeline importer. Importing makes a pipeline available
to the installation. Keep private YAML in Personal if that is unsuitable.
The library revision is distinct from the version declared in YAML.

## Provider setup

Admin → Providers selects a protocol. The API root for chat includes its
version path, for example `https://models.example/v1`. The client appends
`/chat/completions` or `/messages`. Ollama uses `/api/chat`. Add a model
with its upstream name, context length and provider. The task form shows
the model and provider together.

For a keyed provider, set the following on every worker, using a secret
injected by the operator. This example uses placeholders.

```dotenv
PROVIDER_CREDENTIALS={"team":["https://models.example/v1","REPLACE_IN_SECRET_STORE"]}
MCP_MODULES={"docs":{"url":"https://tools.example/mcp","kind":"mcp_search","tool":"docs.search","workspaces":[7],"token":"REPLACE_IN_SECRET_STORE"}}
```

Use `team` as the provider secret ID. The worker requires the configured
HTTPS root to match the effective model URL. A model override cannot
redirect that key. The ordinary task API and logged request omit the key.
Do not place credentials in the shared Compose env file if the API should
not receive them. Supply these variables to the worker service only.
A compatible endpoint without a key may use HTTP on a trusted network.
Chat adapters request JSON in the prompt and the engine validates it.
Provider support for parameters and model limits varies. Test a real
structured response before enabling a model for a team.

## MCP module contract

The worker is the MCP client. For a managed or self-hosted service the
operator needs a reachable HTTPS Streamable HTTP endpoint, trusted TLS
certificate, optional bearer token, allowed workspace IDs, tool name and
one contract below. The operator must verify the server and its side
effects. Bind only trusted read-only tools. A library entry describes
the contract and suggested tool name. It does not select a server or
grant access. On install, the owner enters their own worker alias, e.g.
`docs`. The worker resolves the alias and checks workspace ID and type
before connecting. The configured tool name is authoritative.

| Contract | Arguments sent | Required structuredContent |
|---|---|---|
| mcp_search | `{"query":"...","limit":5}` | `{"results":[{"url":"https://example.org","title":"...","snippet":"..."}]}` |
| mcp_context | `{}` | `{"text":"..."}`, up to 8000 characters |

Format 2 reads context on first use and saves it in the task directory
for subsequent steps, revisions and restarts. Legacy tasks read it again
on each run. A search step takes queries from the pipeline and
sends each to the selected module. If none is selected it uses SearxNG.
Module failure does not silently send data to another search provider.
The worker sets a 25-second deadline per invocation. Pages still go
through the fetch checks. The model never chooses an endpoint, receives
a bearer token or executes a shell command. Model-generated queries can
contain task information. Only select a search service allowed to see it.

For future agents, a step should declare an allowlist, argument schemas,
call and time budgets, and an approval rule for writes. Intersect the list
with workspace permissions. Let the model propose a typed call. Validate
it in the worker, require approval for side effects, record the decision
and treat the result as data. This general tool loop, OAuth onboarding,
hosted provisioning and automatic plugin installation are not implemented.

Protocol references: [MCP transport](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports),
[MCP tools](https://modelcontextprotocol.io/specification/2025-11-25/server/tools),
[Chat Completions](https://platform.openai.com/docs/api-reference/chat/create)
and [Anthropic structured output](https://platform.claude.com/docs/en/build-with-claude/structured-outputs).

## Worker pool

In an isolated environment, apply migrations first. All workers must run
the same revision with identical paths, storage, credentials and module
configuration. Never mix older workers that globally reset running tasks
with the new pool. After a coordinated upgrade, an example Compose command
is `docker compose -f compose.server.yaml up -d --scale worker=2 worker`.
This requires the external PostgreSQL network described in DEPLOY.md.

- Idle workers pull the oldest unlocked task. A faster worker becomes
  available earlier. This is basic load distribution without a dispatcher.
- A short transaction locks the queue row with SKIP LOCKED. A second
  transaction takes a PostgreSQL advisory lock on the task ID before
  committing running status. The lock spans step commits. The negative
  key -1 serializes built-in pipeline sync.
- Startup and periodic recovery skip live locks. Orphaned tasks, steps
  and calls are repaired together. Cleanup also skips locked outbox rows.
- Budget one extra DB connection per active worker. Avoid idle transaction
  timeouts below the longest task duration. If a DB session disappears
  during an external call, its lock can disappear first. Retries can repeat
  remote work. This is not exactly-once execution. A fencing token checked
  on every write is a follow-up for network partitions.
- Scaling does not allocate GPUs or impose global provider quotas. Use a
  single worker for a constrained GPU until the endpoint can handle more.
  A worker pool with different capabilities needs routing before use.
