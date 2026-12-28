# Science Room user guide

How to use the Science Room web app. For running it yourself see
`DEVELOPMENT.md` (your computer) or `DEPLOY.md` (the test server). For a
short guided tour see `docs/TRY_IT.md`.

## What Science Room does

You give Science Room a task, for example "Why is the sky blue?". The selected
language model works on a research task in many small steps: it plans web searches,
reads the pages, takes short facts **with exact quotes**, checks them, and
writes a text. Follow the numbered references to check a fact against its
source and quote. Review sentences marked **no source** before accepting
the result. The model can leave claims without a citation.

A person then **reviews** the result: accept it, or reject it with a
comment, and the model tries again. An accepted result can be
**published** to a public feed.

## Words

| Word | Meaning |
|---|---|
| Workspace | A project folder for people, tasks and files. Private or public. |
| Task | One request to the model, for example a research question. |
| Pipeline | The recipe a task follows (today: `research`). A list of steps. |
| Step | One part of the pipeline: plan, search, fetch, summarize, verify, synthesize, write. |
| Model call | One question to the model inside a step. You can read its full prompt and answer. |
| Work | The result of a task: a text, its sources and quotes. |
| Source / quote | A web page, and the exact sentence taken from it as evidence. |
| Review | A person's decision about a work: accepted, or rejected with a comment. |
| Publisher | A public name (yours, or a project's) that publishes works. |
| Publication | A published work in the public feed. |

## Account

- **Sign up** with email, username (3–32 letters, digits or `_`), name and
  a password of at least 8 characters.
- You stay logged in on this browser for 30 days after your last visit.
  Open the avatar at the top right and choose **Log out**.
- Guests can read **Publications** and browse **Public labs**.
- After login, choose a workspace on **Home**. Its recent tasks and the
  **New task** button use that workspace. Use **All tasks** to see more.
- **Library** separates private items, workspace copies and community
  releases. **Admin** is visible only to admins.

## Workspaces

Open **Workspaces** to browse three tabs.

- **Mine**: where you are the owner or a member.
- **Public**: public workspaces of other people.
- **Free to take**: public workspaces that were archived and have no owner.

**New workspace** creates a private workspace; you are its owner.

Open **More actions** for visibility, archive and deletion. Confirm each change.

| Button | What happens |
|---|---|
| Settings → Edit name and description | Change name and description. |
| Make public | Everyone can see the name, the description and accepted works. **Cannot be undone.** |
| Archive | Finish or cancel queued and running tasks first. All members are removed. Private archives keep personal gateway grants. Public archives release ownership and revoke grants. |
| Unarchive | A private archived workspace becomes active again (members do not come back). |
| Delete | Only an active workspace without tasks. Its files are deleted too. |

Others may see **Take** (a free workspace: you become the owner) or
**Leave** (you are a member and want to go).

### Tabs on a workspace page

People inside the workspace see tabs: **Tasks**, **Works**, **Files**,
**Members**, and **Activity** (owner and editors). Visitors of a public
workspace see only its accepted works.

Owners and editors also see **Settings** in active workspaces. Open
[Workspace cloud](EXTENSIONS.md#workspace-cloud) for skills, context,
plugins, MCP servers and API gateways. Owners can also start and test
[container tools](CLOUD.md) under **Settings → Containers**. Select the setup option when
creating a workspace to open this tab immediately.

## Account and connections

On the test server, connect to Tailscale and [open the app](http://home-server:8000).
Check that you have reached the HTTPS address on port 10443. Bookmark
that address. Sign in again if you previously used the HTTP site.

Open your avatar to rename your profile, manage **My API gateways**,
sign out here or confirm **Sign out everywhere**. Configure keys and
models on the account page. The app checks local key storage configuration
before showing key fields. This check cannot prove the vault is reachable
or a provider accepts the key. Use **Settings → API gateways** to link
or unlink a workspace. In **Containers**, copy the setup request if the
host or approved images are missing.

To try a tool on the test server, open your own workspace and go to
**Settings → Containers → New container**. Choose MCP context and the
prepared **FastMCP notes** image. Give the resource a name and enter
`notes` as the tool. Save, start, wait for **Running** and select **Test run**.
The result should contain `From prepared FastMCP`. Stop it when done.
For your own code, choose **Python 3.13** and see the [examples](CLOUD.md#tool-contracts).
Keep keys out of code. Use [HTTPS MCP connections](EXTENSIONS.md) for remote services.

## Members and roles

Every person in a workspace has the base role **member**. Two roles can
be added on top. The owner is not a role; there is one owner.

| What | Owner | Editor | Reviewer | Member |
|---|:-:|:-:|:-:|:-:|
| See tasks, steps, model calls, works, files, members | ✓ | ✓ | ✓ | ✓ |
| Download files | ✓ | ✓ | ✓ | ✓ |
| Create, queue, edit, cancel, delete tasks | ✓ | ✓ | | |
| Upload and remove files | ✓ | ✓ | | |
| Review any task | ✓ | ✓ | ✓ | only if assigned |
| Add skills, context and personal gateway grants | ✓ | ✓ | | |
| Connect MCP servers, install plugins and remove unused resources | ✓ | | | |
| Read the activity log | ✓ | ✓ | | |
| Give / take the reviewer role | ✓ | ✓ | | |
| Give / take the editor role | ✓ | | | |
| Add and remove people | ✓ | | | |
| Edit, archive, make public, delete the workspace | ✓ | | | |
| Publish a work | ✓ | | | |

On the **Members** tab the owner adds people by **username or email**.
Roles are checkboxes next to each person. The first row is the owner.

## Files

On the **Files** tab the owner and editors can **upload** files (several
at once, up to 50 MB each) and **remove** them. Everyone inside can
download them. (The research pipeline does not read files yet; they are
for the people of the workspace.)

## Tasks

Open **Tasks → New task** to create a draft.

- **What would you like to do?** Pick a goal and check the pipeline version.
- **Title** and **Task** describe the work in plain words.
- **Provider and model**. Select an installation provider or a personal
  gateway connected to this workspace, then choose an available model.
- **Workspace resources**. Check skills, context, tools and plugins for this pipeline.
- **Reviewer**: who must review the result (default: you).

### Pipelines

| Pipeline | For | Time (3B model) | Result |
|---|---|---|---|
| `research` | a question that needs a few web sources | 3-4 min | text with sources and quotes (8 readable pages) |
| `deep_research` | a big topic | 25-40 min | sub-questions, 3 search rounds that fill the gaps, up to ~65 pages, one section per sub-question |
| `code` | a small program (1-2 files) | 1-2 min | the files, static check results, usage notes |
| `python_cli` | a Python command-line tool | 3-6 min | requirements, 2-4 files with tests, two check-and-fix rounds, review notes, usage |
| `search_plan` | prepare a search for manual review | varies | queries without a web request |
| `rofl_article` | write satire | varies | a comic article without fact checking |
| `refactor` | improve a small Python file | varies | revised code, static checks and review |

Code is **checked statically only** (syntax and `ruff`): it is never run.
Read it and its review notes before you accept it. Code works have no
sources, so they show no "Sources and quotes" card.

**Language.** Write the task in the language you want the result in.
Science Room finds it by the alphabet (Cyrillic → Russian, …) and tells the
model to write in it. Quotes stay in the language of their source (they
must be exact), so a Russian report can quote English pages. If a
section still comes back in another language, its step summary says so.

Use **Accepted inputs and steps** to check which steps see each resource.

- **Use installed** shows workspace items and explains blocked choices.
- **Browse compatible** lists matching [catalog](EXTENSION_CATALOG.md)
  items. Installation shares a copy with the workspace. Select **Use in
  this task** separately to attach it.
- **Add my own** accepts a new resource or a library copy. Open **Set up
  tools in another tab** for servers, plugins, containers and gateways.
- Check **Before you save** for the destination, reviewer and resources.
  Changing the pipeline keeps compatible selections. Detach highlighted
  items or switch back. Escape asks before discarding changes.

**Save draft** saves without running. Use **Edit** to adjust attachments,
text and model within the pinned version. **Queue** starts execution.
If a task waits, check the reason and elapsed time. Copy the task number
for an admin if needed.

```mermaid
stateDiagram-v2
    [*] --> draft
    draft --> queued: Queue
    queued --> running: the worker starts
    running --> in_review: the work is written
    running --> failed: preparation, execution or assembly failed
    running --> queued: retry after interruption
    in_review --> done: Accept
    in_review --> queued: Reject (with a comment)
    queued --> cancelled: Cancel
    running --> cancelled: Cancel
    in_review --> cancelled: Cancel
```

| Status | Meaning |
|---|---|
| Draft | Created, not started. Can be edited. |
| Queued | Waiting for a compatible worker and capacity. The task shows the latest known reason. |
| Running | The worker is doing the steps. The page updates every 3 seconds. |
| In review | The work is ready; the reviewer decides. |
| Done | Accepted. Can be published. |
| Failed | Check the task reason and any failed step. **Copy to draft** carries over text and selections. Check the current version and replace unavailable choices. |
| Cancelled | Stopped by a person. Cannot be started again. |

Cancel a running task before deleting it. A published task links to its publication.
For failed tasks, use **Copy to draft** and check the inputs before queueing again.
If the pipeline changed during creation, refresh the plan and check
attachments. Your input stays in the form. A headings plugin needs a line starting with `#`.

### Watching a task

The task page shows every step with an icon (waiting, running, done), a
short summary (for example "3 search queries") and how long it took.
Under each step are its **model calls**: status, tokens, time, and marks
like *cut off* or *not valid JSON*. **Click a call** to read the full
system prompt, prompt, the expected JSON shape and the model's answer.
This is the best way to understand why a result is good or bad.

## Reading a result

When the work is written, the task page shows **Result**:

- The text, with section headings. Numbers like `[1]` point to facts.
- Sentences marked **(⚠ no source)**: the model wrote them without a
  fact. Small models do this often. A warning above the text counts them.
  Check them before you accept.
- **Sources and quotes**: every web page used, and the exact sentences
  taken from it, with the claim each one supports.

Text from the model and from web pages is shown as plain text only: no
scripts, no images from other sites.

## Reviewing

The **Review** card appears when a task is *in review*, for the assigned
reviewer, the owner, editors and reviewers.

- **Accept**: the task is done.
- **Reject and run again**: write a comment first (the button stays off
  without one). Say what to fix, for example "Sentence 2 needs a source".
  The last steps run again with your comment; the new steps appear under
  *Revision after a rejected review*.

Read the numbered revision before deciding. **Result history** shows
earlier texts and their own quotes. Only **Latest** can be reviewed. If
another tab has already changed the result, read the new text before
trying again. An unavailable file blocks decisions. Contact an administrator.
The owner and editors can change or clear an open assignment. A departing
member loses open assignments. Previous decisions stay in the review list.

## Publishing and the feed

On a **done** task the workspace owner sees **Publish**:

1. Choose one of your **publishers**, or *New publisher…* and type a name
   (unique, shown in the feed).
2. Title (default: the task title) and an optional description.
   The cover preview updates as you type. English and Russian keywords
   select an illustration. A general title can use the description.
   When there is no match, the cover shows a document and pencil.
3. **Publish**. A work is published only once.

**Research in focus** on Home shows up to four of the twelve most recent
publications. The newest comes first. The next places go to different
topics when available. This selection uses dates and topic illustrations.
It does not measure popularity.

**Publications** lists public works, newest first. Search loaded titles,
descriptions and publishers. Use **Load more** for older works. Change
between **Summaries** and **Compact** to show or hide descriptions and
topic illustrations.
Both views search descriptions. The address keeps your search and layout.
Open a work to read the text and any sources and quotes. Use **Large
text** to zoom the article. **In this article** lists sections when at
least three main headings are present. Click the publisher for more works.

## For admins

**Admin** in the header (only admins see it):

- **Models**: add a model (provider, name exactly as the provider calls
  it, for example `qwen2.5:3b`, context length) and tick **Available**.
  Only available models appear in *New task*. For Ollama the model must
  also be pulled on the server: `ollama pull qwen2.5:3b`. **Edit**
  changes a model, including its token budget: **size class** (small
  about 3B, medium about 7-8B, large 14B and more; a *thinking* class for
  models that reason before they answer, like `deepseek-r1`), **tokens
  to think** (thinking classes only, empty = 1024) and **max output
  tokens** (the model's own limit, empty = none).
- **Providers**: where models run. Choose Ollama, OpenAI-compatible Chat Completions or Anthropic Messages. Credential IDs refer to Control configuration. **Edit** changes a provider.
  A blank reference keeps the existing one. Use the removal checkbox to clear it.
- **Workers** shows capacity and placement. Follow **Check worker assignment**
  on a queued task to filter by ID. Resume only after checking the reason
  for a pause. Model RAM and VRAM requirements apply to worker inference.
- **Pipelines**: every pipeline and its versions (built-in or uploaded,
  how many tasks use each); click a version to read its YAML. **Upload
  pipeline**: a new version or a new pipeline from a YAML file; **Check**
  validates it without saving. How to write one: `docs/PIPELINES.md`.
- **Activity**: the global log (admin rights, publishers, …).
- **Admins**: give or take admin rights by **user id**. You find the id
  on the Members tab (`@bob · id 2`). You cannot remove your own rights.
- On any publication: **Remove from the feed** (the work stays in its
  workspace).

The first admin is made on the server: `autolab create-admin <user_id>`.

## Known limits (now)

- Times above are examples from a small local model. Worker pool limits,
  provider quotas, network speed and the model affect completion time.
- `opinion_survey`, `study_notes` and `creative_writing` have no file
  yet (planned).
- Model-generated code is checked statically. Only the owner can submit code for a workspace container.
- English only (all texts are ready for translation).
- No user search, no list of admins.
- Progress is polled every 3 seconds (no live push yet).
- No password reset or email confirmation.
- Use HTTPS or localhost for credentials. See [deployment](../DEPLOY.md).

Ideas for later: `BACKLOG.md`.
