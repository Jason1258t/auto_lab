# Workspaces, community and execution

These instructions apply after migrations 0010 through 0020 and the
matching API, control, worker and frontend update. See [deployment checks](../DEPLOY.md).

## Workspace cloud

Open **Workspaces → your workspace → Settings**. Select **Open settings
after creation** in the new workspace dialog to start there. A workspace
cloud consists of the resources, service connections and gateway grants
available to one workspace. Control runs the built-in operations and
contacts connected services. Workspaces share the installation's compute
and network. Creating a workspace does not provision a VM or start a server.

- **Skills & context** lets an owner or editor write a new item or copy a
  Personal or Community revision. Select a pipeline first to see the input
  names, size limits and steps. Members can read the saved copy. An owner
  can remove unused copies. A task pins its selected copies.
- **Containers** lets the owner [run isolated tools](CLOUD.md). Save Python
  code or choose an approved image. Start, stop and test tools here.
- **Plugins** accepts a JSON manifest from the owner. See the example below.
- **MCP servers** shows built-in search, approved tools and the owner's
  server registrations. The owner connects tools. Editors can use them.
- **API gateways** shows providers and models available here. Owners and
  editors can grant access to their own [account gateways](DISPATCH.md#personal-gateways).
  Public archive revokes the grant. Private archive keeps it.
  A grant applies to this workspace. Changing a key or adding a model
  changes that account gateway across all its workspaces.

In **New task**, choose a goal. **Use installed** lists workspace copies.
**Browse compatible** shows matching skills, profiles and plugin presets.
**Add my own** creates a resource or copies a library item. Tool setup
links open the matching settings section in a separate tab. Return to the
form and refresh choices. Confirm **Use in this task** to attach an item.
Changing the pipeline preserves choices. Remove incompatible items or
switch back before saving. **Edit** can replace draft attachments within
the pinned version. Queueing freezes that selection.

### Catalog

Open [Library → Catalog](EXTENSION_CATALOG.md) to review and install
skills, agent profiles, local plugin presets and Cloudflare Docs search.
Profiles are step instructions. They have no tools of their own.

### Plugin manifest v1

Try this in **Settings → Plugins**. Name it `Distinct terms`, then install.

```json
{
  "version": 1,
  "input": "research.survey_terms",
  "operation": "unique_lines",
  "max_chars": 1000
}
```

Choose `research` or `search_plan` and tick the plugin in a new task.
Control reads the task text and runs the named operation. The result
occupies one declared Format 2 context input. A second plugin or a note
cannot occupy the same input. Only steps that declare this input receive
the result as reference data. The original task text stays unchanged.

| Operation | Output |
|---|---|
| `unique_lines` | Trim each line, skip empty lines and keep the first occurrence of each line. |
| `number_lines` | Prefix each line with its number, starting at 1. |
| `headings` | Keep lines starting with a hash after leading whitespace. |

The output is cut to `max_chars`, between 1 and 8000 and within the
pipeline input limit. The API blocks queueing if a local plugin produces
empty output. Edit the input and try again. Unknown fields and
operations are rejected. Version 1 plugins have no file, network, shell, model
or credential access. Version 1 accepts workspace manifests only.

### Register your MCP server

1. Run a trusted read-only MCP tool that follows one of the
   [two contracts](#mcp-module-contract). Use a public HTTPS Streamable
   HTTP endpoint with a valid certificate. Keep secrets out of the URL,
   including its path. Queries, fragments and embedded credentials are
   rejected. The web app itself needs HTTPS or localhost for registration.
2. In **Settings → MCP servers**, enter a unique name, endpoint, exact
   tool name and contract. Register each tool separately. For bearer
   authentication enter only the token. This needs the same
   [OpenBao roles](DISPATCH.md#openbao-setup) as personal API gateways.
   A server without credentials needs no vault.
3. **Register server** checks the address and stores the connection.
   The first selected task makes the MCP request. Registration does
   not test authentication or call any tools. Use a search module with
   `research` or a context module with `code` or `python_cli`.
   Owners see the last attempted call and the last structured MCP response
   recorded by Control. This does not certify the returned data or prove
   the server is online now. Existing connections start with unknown times.
4. **Disconnect** deletes the stored token and connection. Revoke the
   credential at its issuer separately. An in-flight request may finish.
   Earlier tasks keep their tool labels and saved results. Future calls
   to a disconnected server fail. Use a fresh name when an older task
   retains the old one. Disconnect before deleting a workspace or archiving
   a public one, which releases ownership.

The API returns endpoint details only to the owner. Members see the
resource name, contract and tool label. Control checks the owner,
workspace and token binding at call time. For owner-provided endpoints
it resolves the address again, connects to a checked public IP with
the original TLS server name, rejects redirects and limits each response
to 2 MiB without compression. Operators should also enforce network
egress limits for control. Only connect trusted services. A tool name
and contract cannot guarantee that a remote implementation is read-only.

### Approved catalog

An operator can host tools alongside Science Room or elsewhere. Configure
`MCP_MODULES` on control and restart it. For example, grant the first
tool to all workspaces and the second only to workspace 7.

```dotenv
MCP_MODULES={"papers":{"url":"https://papers.example/mcp","kind":"mcp_search","tool":"papers.search","public":true},"notes":{"url":"https://notes.example/mcp","kind":"mcp_context","tool":"notes.read","workspaces":[7]}}
```

Use lowercase aliases starting with a letter, up to 63 characters with
digits, dots, underscores or hyphens. Public means available for workspace
installation. Anonymous users cannot browse the catalog. The API asks
control for aliases, contracts and tool names over NATS. Only the owner
can connect a tool. Control checks access again on execution. Keep
credentials in the control environment. SearxNG uses its built-in JSON
adapter and needs no MCP registration.

## Three explicit scopes

| Scope | Who can see it | What changes it |
|---|---|---|
| Personal | The account owner | Save a private revision. A different user cannot publish it by ID. |
| Workspace | People with inside access, even if the workspace itself is public | An editor adds a copy of a skill or context. Only an owner connects a module. |
| Community | Signed-in users of this installation | An author previews and publishes a revision. Only that author can withdraw it. |

## Community packages and stars

Search by name, title or description and filter by type and author.
Use **Link to this release** to share a specific version with another
signed-in reader. **Make a private copy** starts your adaptation at v1.
Publishing that copy keeps a link to the original release until withdrawal.
An agent profile installs as a skill. Select a matching skill input before
running a task. An agent profile cannot grant itself access to tools.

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
  T --> R["Control"]
  R <--> E["Registered worker"]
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

For account keys use [Library → Gateways and OpenBao](DISPATCH.md#personal-gateways).
The following settings apply to installation-wide providers.

Admin → Providers selects a protocol. The API root for chat includes its
version path, for example `https://models.example/v1`. The client appends
`/chat/completions` or `/messages`. Ollama uses `/api/chat`. Add a model
with its upstream name, context length and provider. In a workspace, select a provider first.
The model list shows only its available models. See [task selection](DISPATCH.md#provider-selection-and-placement).

For a keyed provider, set the following on control, using a secret
injected by the operator. This example uses placeholders.

```dotenv
PROVIDER_CREDENTIALS={"team":["https://models.example/v1","REPLACE_IN_SECRET_STORE"]}
MCP_MODULES={"docs":{"url":"https://tools.example/mcp","kind":"mcp_search","tool":"docs.search","workspaces":[7],"token":"REPLACE_IN_SECRET_STORE"}}
```

Use `team` as the provider secret ID. Control requires the configured
HTTPS root to match the effective model URL. A model override cannot
redirect that key. The ordinary task API and logged request omit the key.
Do not place credentials in the shared Compose env file if the API should
not receive them. Supply these variables to the control service only.
A compatible endpoint without a key may use HTTP on a trusted network.
Chat adapters request JSON in the prompt and the engine validates it.
Provider support for parameters and model limits varies. Test a real
structured response before enabling a model for a team.

## MCP module contract

Control is the MCP client. For a managed or self-hosted service the
operator needs a reachable HTTPS Streamable HTTP endpoint, trusted TLS
certificate, optional bearer token, allowed workspace IDs, tool name and
one contract below. The operator must verify the server and its side
effects. Bind only trusted read-only tools. A library entry describes
the contract and suggested tool name. It does not select a server or
grant access. For a library copy, the owner selects an approved alias such as
`docs`. Control resolves the alias and checks workspace ID and type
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
Control sets a 25-second deadline per invocation. Pages still go
through the fetch checks. The model never chooses an endpoint, receives
a bearer token or executes a shell command. Model-generated queries can
contain task information. Only select a search service allowed to see it.

For future agents, a step should declare an allowlist, argument schemas,
call and time budgets, and an approval rule for writes. Intersect the list
with workspace permissions. Let the model propose a typed call. Validate
it in the worker, require approval for side effects, record the decision
and treat the result as data. This general tool loop, OAuth onboarding,
automatic image downloads and automatic plugin installation are not implemented.

Protocol references: [MCP transport](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports),
[MCP tools](https://modelcontextprotocol.io/specification/2025-11-25/server/tools),
[Chat Completions](https://platform.openai.com/docs/api-reference/chat/create)
and [Anthropic structured output](https://platform.claude.com/docs/en/build-with-claude/structured-outputs).

## Worker pool

Follow [registration and scheduling](DISPATCH.md#configure-and-inspect-a-pool).
API and control share backend settings, data paths and the log store.
Run matching worker code with one unique token per process. Workers have
no storage credentials or shared data directory. Stop older workers before
starting control. The default pool runs one task at a time.
