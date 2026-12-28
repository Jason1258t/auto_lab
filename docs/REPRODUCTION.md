# Research reuse

## Compare results

Open **Compare results** on an accepted work or article. Search for
another publication or paste a local work, accepted task or article link.
**Swap sides** reverses the direction. Each reader needs access to both
sides of a shared link. From a completed repeat, **Compare with original**
opens the pair directly. If the original is gone, a team member can use
a matching saved result in the fork.

- **Report changes** shows changed Markdown lines, including conclusions.
  Long reports above four million line pairs use a full side-by-side view.
- **Evidence** lists changes to distinct cited claims, source locations
  and exact claim, quote, location and placement combinations. Repeated
  links count separately. A match also requires the same report text
  and evidence order. Different wording can express the same idea.
- **Quality and cost** compares counts, explicit missing-source markers,
  votes, ratings and available usage. These signals do not verify claims.
  Estimates use current catalog rates per million tokens over all attempts.
  Unpriced local Ollama calls count as free. Missing rates or incomplete
  usage can leave the estimate blank. Private articles, saved results
  and personal gateways expose no usage here.

## Trace a research branch

Open **Research tree** on an article, accepted result or workspace.
Expand a branch or use **Compare with parent** to inspect a change.
A reproduction records an attempt with the original method. Its label
says nothing about whether the conclusions agree. A follow-up starts
from a publication. Workspace links show forks, including public archives
and new labs created from articles since migration 0022. Older article
snapshots have no automatic link. Removing a source leaves the copy intact.

Only readable branches appear. The view keeps the selected item, searches
up to eight levels in each direction and shows up to 80 nodes. Open a
different node to move through a longer chain. Both tools use stored
results and make no model calls.

## Choose a starting point

| Starting point | What the reader gets | What the new task uses |
|---|---|---|
| Publication from a private workspace | Public article, publisher and evidence only | Reader's question, current pipeline and chosen model |
| Public work or its publication | Method, report and evidence | Original pipeline version and a reviewed draft |
| Accepted task inside the team | Task details visible to the team | Same workspace, original inputs, resources, version and model if available |
| Public workspace, including an archive | Independent copy of the description and latest accepted works with sources and quotes | Choose a saved work to prepare a draft in the new workspace |

On any article, **Build on this publication** saves the published result
in a new private workspace. Open **Snapshot**, then **Start a follow-up
study**. Include any excerpts relevant to the question yourself. The
application never feeds the article to a tool or model automatically.
This path also works if a publisher chose a different title.

On a public workspace, **Fork workspace** keeps the original owner or
free archive unchanged. The copy has a new owner. It starts without
members, tasks, private files, reviews, credentials, gateways, logs,
containers or executable tools. Text installation is optional. Shared
agent profiles are plain skills. Review and attach them in the draft.
The original team keeps all rights to its own workspace.

## Share a method

Only accepted work has a method. In an active public workspace, the
owner opens the task and chooses **Method and reproduction**, then
**Review input for sharing**. Check the exact title and question. Select
each attached skill or context to include. Sharing is off by default.
Plugins and MCP settings are excluded. Stopping sharing cannot recall
existing copies. A private team can repeat a task in place. Publishing
an article from a private workspace never grants access to its method.

A method lists the pipeline name, version and SHA-256, ordered step kinds,
resource kinds, model name for non-personal providers, evidence counts,
revision and result digest. Copy the JSON for comparison. When input is
private, supply a new question. Review bindings and model differences.
Saving creates an editable draft. Queue it separately. The normal worker,
evidence and review rules apply. Open the accepted task's method to see
whether the report and evidence match the original.

## API and storage

All paths use the /api/v1 prefix.

- GET /methods/{source} accepts work:ID or publication:ID. The method uses
  a public publication ID in the article path. It omits the task ID,
  workspace ID, personal provider, paths, prompts from calls and logs.
  A private article returns 404 on this path even to the publisher.
- PUT /tasks/{id}/share-input takes revision, shared and optional
  resource_ids. Only attached text resources are eligible.
- POST /workspaces/{id}/fork takes name and optional install_text.
  POST /publications/{id}/fork takes name. The single JSON snapshot
  commits with the new workspace under the normal upload size limit.
  GET /workspaces/{id}/snapshot requires access inside that workspace and
  checks the file hash. Download research-snapshot.json from Files.
  Removing the file removes the saved reference. Existing tasks survive.
- For a reproduction pass source and pipeline_version_id to the normal
  input preview. Send the method's origin and pipeline_version_id on
  task creation. The server verifies the accessible source, revision,
  digest and pipeline file. A local verified snapshot can supply the
  method after the original work is removed. New tasks check the target
  workspace's permissions, available models and resource bindings.
- For an article follow-up pass based_on_publication_id instead of origin.
  The server checks the saved article in this workspace. The revision is
  null. A task origin never grants access to the source.
- The result digest is SHA-256 of compact UTF-8 JSON with no ASCII escaping.
  The value is [markdown, evidence]. Each evidence entry is [location,
  quotes]. Each quote is [claim, quote, placement]. Ordering follows the
  stored sources and quotes. IDs and access times do not affect the digest.
  Changing the report heading can change it.

A matching digest compares output. It does not prove that the two runs
used identical inputs or give independent scientific validation. Earlier
review comments, model weights, sampling and changing web or tool responses
are outside this snapshot.
