# Science Room UX recheck · 27 December 2026

**A workspace owner could plan a search, change the resources after saving,
correct a blocked draft and review a new result without leaving the app.**
A paused worker still needs an operator. On one run the reason was temporarily
unavailable. The task stayed queued and later showed the pause. No lost draft,
unexpected tool selection or decision on old text appeared in these runs.

This follows the [original walkthrough](UX.md) and [lifecycle recheck](RECHECK.md).
It covers local source on `feature/worker-broker` with [0019](../../migrations/versions/0019_operation_times.py).
The [guide](../USER_GUIDE.md) describes the controls. This was an expert
walkthrough with disposable accounts. It cannot establish how easily new
users will find those controls without help.

## What we tried in Chromium

1. **Plan a search.** Open New task in a workspace at 390 px. Pick the
   [goal](ux-after/goal-final.png), then check the version. Install Search
   strategy and Unique terms. Installation left the choice open. Select
   [Use in this task](ux-after/use.png) and check both names before saving.
   After saving, [edit the draft](ux-after/edit.png), detach the plugin and
   reload. Only the skill remained. No model call was needed to edit.
2. **Start in the catalog.** Install Scope from headings and start a draft.
   The suggested item was unchecked. Attach it and two other items. Change
   from `search_plan` to `research`. The form flagged incompatible inputs
   and disabled saving. Switching back kept all three selections. The
   [summary](ux-after/summary-dark.png) shows what will be sent and where.
3. **Correct bad input.** Save plain text. The [blocked draft](ux-after/blocked.png)
   named the headings plugin and gave a correction. Edit the input to start
   a line with `#`. After reload, all three items remained and
   [Queue was available](ux-after/fixed.png). We stopped before running
   this draft. This prevents the old failure before step one. For a task
   that has already failed, Copy to draft lets the author check the
   previous selections and correct the text before queueing.
4. **Explain a wait.** Pause the only worker and queue the edited search
   task. The [task](ux-after/queue.png) gave a safe reason and queue age.
   The admin link opened [placement](ux-after/placement.png) with the
   matching task ID. Resume released the queue. An operator can return
   to the task. Users can copy the ID without seeing worker details.
5. **Review the right result.** Reject revision 1 with a comment. Wait for
   different text on [revision 2](ux-after/review.png), check the comment
   and [desktop result](ux-after/desktop.png), then accept. Publish became
   available. The [earlier two-session check](RECHECK.md#client-contracts-and-browser-check)
   also covers stale decisions. We did not repeat guest publication in this pass.
6. **Keep the draft while finding settings.** Escape from the nested form
   returned focus to Add my own. Open the plugins section in a separate
   tab and return. The title survived both paths. Closing a changed draft
   asks for confirmation. Reloading an unsaved page can still lose input.
7. **Find account and setup controls.** Open the [avatar](ux-after/account.png),
   [personal gateways](ux-after/account-gateways.png), workspace tool sections
   and [containers](ux-after/containers.png) at 320 px. No key was requested
   for an unconfigured store. Edit an [existing provider](ux-after/provider.png),
   save a changed name and restore it.

## Other paths and limits

These checks use the client code, automated tests and the prior lifecycle
audit. They did not all run end to end in this browser pass.

| Original user goal | Current behavior |
|---|---|
| Start a lab and find extensions | The setup option opens settings. Edit name and description has a narrow scope. Library explains the catalog, shared entries, personal items and workspace copies. More actions groups publication of a workspace, archive, leave and delete with confirmation. |
| Choose a model and reviewer | The model list follows its provider. The form can select a sole option. It shows the destination, reviewer and tools before saving. A removed assignment appears unassigned. |
| Connect a gateway | Personal keys and models live under the account. Workspace settings show grants. Secure transport and local storage configuration are prerequisites. The check cannot prove OpenBao or a provider will accept a request. |
| Select search and custom tools | The form explains built-in search and tool overrides. Registration, last attempt and last structured MCP response are separate. A response can still fail pipeline validation. |
| Run custom code | An owner can copy a setup request if the host or images are missing. Actual execution needs a configured host and approved images. |
| Use a personal pipeline, agent or file | An admin imports runnable YAML. Agent profiles supply instructions. Workspace uploads are for sharing. Add text as context to send it to the model. |
| Work with a team, archive and publish | The API rechecks actions. Archive requires idle work and blocks review. A published task offers View publication and explains the deletion restriction. See [role and publication checks](RECHECK.md). |
| Manage an account or provider | The avatar groups display name, gateways, logout and confirmed logout everywhere. An empty credential reference keeps the saved one. Removal is explicit. Control resolves global credentials. Model settings include RAM and VRAM. |

## Layout and accessibility

No document or open dialog scrolled sideways on the sampled screens at
320, 390 and 1280 CSS pixels. We checked light and dark views. The first
pass showed a clipped version in the narrow selector. The selected goal
now has a short label with the version and description below. Moving logout
into the avatar also freed header space. Main controls use a 44 px minimum
height on narrow screens and coarse pointers.

From theme values, the light input border against white rose from 2.28:1
to 3.70:1. The dark border against the card measured 3.32:1. Muted text
measured 5.78:1 on the light page and 8.52:1 on the dark card. These
samples and keyboard checks do not certify WCAG compliance.

## Reproducibility and residual risk

- Real local API, Control, PostgreSQL 14.21, NATS JetStream 2.15.4, outbound
  worker and file logs. A local HTTP fixture supplied Ollama responses.
  No external model calls, shared data changes, CI or deployment.
- **Intermittent diagnostic delay.** During a repeat under load the page
  reported an unavailable reason through a 12 second check. The
  [observer](../../backend/autolab/dispatch.py) allows 400 ms for a reply.
  Checking the same task again showed the pause. Check by ID before
  retrying work. The exact cause of the delay was not isolated.
- `npm test -- --maxWorkers=1` passed 141 tests in 22 files. Build passed.
  Lint had six component export warnings. The scene chunk still exceeds
  the Vite warning threshold. Generated OpenAPI matched the snapshot.
- `uv run pytest -q -rs` passed 272 tests. Four skipped checks need images,
  FastMCP, external MCP access or MongoDB. Ruff and format checks passed.
  Migration and SQL snapshot produced matching schema and seed dumps.
  Alembic check, diagram checks and the rollback demo passed locally.
- Before rollout, rehearse on the target Linux stack with configured
  services. Check physical touch and screen readers. Give new users the
  first three goals above without control names. Record their first wrong
  turn, requests for help and final selections. Ask reviewers which text
  they accepted and operators why a task waited.
