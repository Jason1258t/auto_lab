# Extension catalog

Open **Library → Catalog** (`/library?tab=catalog`) or **Settings → Browse
the catalog** in a workspace. Search by pipeline, repository or resource
name. Open a card to check the exact payload, source, permissions and
compatible built-in pipelines. The catalog ships with the web client.
Browsing it makes no requests to GitHub or MCP servers.

1. Choose an active workspace. Owners and editors can add text. Only
   owners can add a plugin or register a server. Select **Add to workspace**
   or **Register server**. A copy is visible to the workspace. A duplicate
   name cannot overwrite the first copy.
2. Open **New task**, choose a compatible pipeline and expand **Workspace
   resources**. Tick the installed name. Check the steps listed below it.
   After installing, **Start a draft** suggests the item. Confirm **Use in
   this task** to select it. A pipeline change keeps compatible choices
   and flags any other items for removal.
3. Save the draft and review it before **Queue**. Installation alone does
   not start a task, publish anything or grant access to external accounts.
   To remove an unused copy, use **Settings**. Disconnect a registered
   server in **MCP servers**. See [workspace rules](EXTENSIONS.md).

For a named skill input you can also use **Add my own → Source →
Catalog** in the draft. Only matching profiles and skills appear there.

## What to try

| Type and card | Installed name | Example |
|---|---|---|
| Skill · Search strategy | `research.query_plan v101` | Choose search_plan to draft public queries without sending them. |
| Skill · Cited synthesis | `research.cited_synthesis v101` | Use research or deep_research to combine repeated findings and keep conflicting evidence separate. |
| Skill · Technical writing | `style v101` | Use code or python_cli for usage notes, or research, deep_research or rofl_article for prose. |
| Skill · Python test planning | `coding.test_plan v101` | Select python_cli to plan isolated test cases. The pipeline does static checks only. |
| Skill · Python naming | `conventions v101` | Select code or python_cli to guide writing and repairs. |
| Agent profile · Literature reviewer | `research.quote_check v101` | Choose research or deep_research for evidence extraction and quote checks. |
| Agent profile · Legacy modernizer | `coding.refactor v101` | Choose refactor with one Python file, or code or python_cli for compatibility guidance. |
| Agent profile · Code reviewer | `coding.review v101` | Use refactor or python_cli to check behavior and error handling during review. |
| Plugin · Unique terms | `unique-terms v1` | Give one term per line to search_plan, research or deep_research. The first occurrence of each term remains. |
| Plugin · Scope from headings | `scope-headings v1` | Start a line with `# Region` in search_plan. With no heading the plugin returns empty context and the task fails. |
| Plugin · Numbered requirements | `numbered-brief v1` | In code or python_cli, give one requirement per line to get a numbered brief. |
| MCP search · Cloudflare Docs | `cloudflare-docs v1` | Choose research for a public question about Workers KV expiration. Also works in deep_research and optional rofl_article search. |

## Sources and permissions

The [catalog payloads](../frontend/src/entities/library/catalog.json)
record the source file and reviewed lines. [Source metadata](../frontend/src/entities/library/sources.ts)
pins each Git revision and supplies the upstream licenses for adapted text.
Counts below are GitHub observations on 2026-12-26. Stars helped discovery.
The contract checks below establish what works.

| Source at reviewed revision | GitHub stars | License | Material used |
|---|---:|---|---|
| [Anthropic](https://github.com/anthropics/knowledge-work-plugins/tree/cda82fc853026cda5cfac488ea6d931cf5c89859/enterprise-search) | 38,646 | Apache-2.0 | Enterprise Search 1.3.0 query and synthesis guidance |
| [GitHub](https://github.com/github/awesome-copilot/tree/72b50b3a8e3730d0d4f715cb8202740894414f74) | 42,451 | MIT | Documentation writer and scientific paper research |
| [Seth Hobson](https://github.com/wshobson/agents/tree/6bd882757248cbe78282d8625b61fec169bf3045/plugins) | 44,126 | MIT | Python Development and Code Refactoring 1.2.6 |
| [Cloudflare](https://github.com/cloudflare/mcp-server-cloudflare/tree/a21972e219289337731a066befb5c66886b9ce7b/apps/docs-ai-search) | 4,557 | Apache-2.0 | Public documentation search service, observed version 0.5.0 |

The first eight entries adapt short passages to one step at a time.
The `v101` suffix is a local copy revision chosen to avoid the starter
packs' `v1` names. Original model choices, commands, file access, BGPT,
private connectors and tool grants are omitted. Profiles use the existing
skill field and task model. There is no autonomous agent or package
installer. The three executable presets use [native manifest v1](EXTENSIONS.md#plugin-manifest-v1).
They run locally in Control on the task text and return bounded, untrusted
context. They need no images, credentials, downloads or extra dependencies.

Cloudflare receives **search queries** when selected in place of SearxNG.
Use public topics. The tool searches Cloudflare documentation only.
It needs no token. Registration requires HTTPS or localhost. The endpoint
is live and can change independently of the reviewed source. The remote
app depends on Cloudflare AI Search and its shared MCP package. Control
uses the existing locked Python MCP client. The tool advertises `query`
and accepted the extra `limit` argument during the test. Control also
limits results locally. The response has `text` instead of `snippet`, so
Control keeps titles and URLs and leaves snippets empty. The pipeline
still fetches source pages and checks exact quotes for evidence.

## Recheck

Run from the repository root with the locked project environment.

```sh
uv run --offline --frozen pytest -q tests/test_extension_catalog.py
cd frontend
npm test -- --maxWorkers=1 src/pages/library src/pages/workspace/WorkspacePage.test.tsx src/features/task-form/TaskGuide.test.tsx
```

The Python checks load actual pipeline YAML, resolve each binding and
compare step access with the access map. The combined research run uses
a fixture model, web pages and MCP results. UI tests use a mock API.
The following separate check contacts Cloudflare with one fixed public
query. It substitutes only the database lookup for the registered tool.

```sh
CHECK_CLOUDFLARE_DOCS=1 uv run --offline --frozen pytest -q tests/test_extension_catalog.py -k live_cloudflare
```

On 2026-12-26 the public endpoint answered initialization, tool discovery
and a search for `Workers KV expiration`. Control returned two documentation
URLs. This checks connectivity and result shape at that time. The check
does not measure ranking quality, model accuracy or service availability
from another host. Recheck before release. If the contract changes,
remove the entry until a new check passes.
