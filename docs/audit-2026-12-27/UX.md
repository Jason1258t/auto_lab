# Can users operate Science Room? · 27 December 2026

> Historical walkthrough before migration 0018. See the [follow-up audit](RECHECK.md)
> and the [UX recheck at 0019](UX-RECHECK.md) for current behavior and limits.

**Partly.** A new owner can publish a result without help once an operator
has configured a model and a worker. The main risks appear when a user
changes an earlier choice, relies on a revised result or needs to diagnose
a failure. These paths need product changes as well as clearer labels.

This is a task-based expert walkthrough of the [local build](README.md).
It does not measure success rates with first-time users. **Browser** means
a path was exercised in Chromium. **Code** means the UI or API was inspected.
**Partial** names the part that was tested. All data was local and disposable.

## What users can reach

| Goal | Evidence and outcome | Remaining friction |
|---|---|---|
| Start a lab | Browser. Sign up → Home → New workspace → Tasks worked. The empty home gives one clear action. | The setup checkbox opens settings afterwards. The small Edit dialog changes only the name and description. |
| Find extensions | Browser. [Settings](settings.png) groups five owner sections. Browse the catalog preselected the workspace. | Library separates Catalog, Community, Personal and workspace copies. New users must learn which collection contains runnable items. |
| Install a plugin | Browser. [Unique terms](plugin.png) showed the input contract and compatible pipelines. Installation worked at 390 px. | The next step goes back to the workspace. The draft's Add resource does not install plugins. Its Settings link opens a new tab at Skills & context. |
| Add a skill in a draft | Browser. New task → search_plan → Add resource → Source → Catalog → Search strategy worked. The draft stayed open. | After install there were zero selected items. The explicit choice is useful for consent. It needs a visible follow-up action. |
| Use a plugin and skill together | Browser. Checked both, saved, queued and reached review at 390 px. The task showed the two names. | Changing the pipeline clears choices. [Editing a saved draft](edit.png) cannot change attachments. |
| Choose a provider and model | Browser. With two providers the list started unselected. Switching between Ollama and a simulated compatible provider showed only each provider's model. Saving the second pair worked. | With one provider and model both are selected automatically. Pipeline selection always starts at the first runnable name, currently code. |
| Connect an account gateway | Partial. Settings → API gateways showed NVIDIA, Sybil, OpenAI and Anthropic. Library → Gateways manages grants across workspaces. | The page asks for a key even when the store is unconfigured locally. No live save, discovery or rotation was tested. Show readiness before asking for a key. |
| Select search and custom tools | Partial. MCP settings opened. The code separates built-in search, operator tools and owner registrations. | The built-in search is direct. A saved remote registration does not establish that the tool works. Show connection, verification and last use separately. |
| Run custom Python or a prepared image | Partial. Containers showed Cloud host offline and an operator hint. Source, start, stop and sample controls exist in code. | Needs enabled host and approved images. Execution and isolation were not tested in this audit. Give the owner a copyable setup request. |
| Run a personal pipeline or agent | Code. Personal YAML can be saved and shared. Admin import makes a version runnable. Agent profiles install as skills. | There is no direct run of private YAML or autonomous delegation. Keep these limits visible before installation. |
| Attach a workspace file | Code. A file can be uploaded and downloaded. Task input and context are separate. | An upload does not become prompt material. Tell users how to supply text as context. |
| Watch execution | Browser. Draft → Queue → In review worked. The task showed steps and calls. | [Waiting for a worker](queued.png) hid the specific reason the [admin could see](reason390.png). |
| Return work for revision | Browser. A comment started a second run and a review history appeared. | **P0.** The old text remained actionable. Compare [before reload](stale.png) with [after reload](after-reload.png). Block decisions until the matching revision loads. |
| Recover from bad input | Browser. A headings plugin without headings failed before step 1. | [The task failed](failed.png) gave no reason, correction or retry. All three steps appeared pending. |
| Work with a team | Browser. A member had no New task, Settings or review action on another person's task. A reviewer could review. An editor could also create and manage tasks. | The editor had both editor and reviewer roles in this check. Removing the assigned person left a [misleading reviewer field](removed-reviewer.png). |
| Archive a private lab | Browser and API. The workspace claims read-only mode. | The task still offered review. Reject started a new run. New work and destructive actions must follow the same archive policy. |
| Publish and read as a guest | Browser. Accept → Publish → new publisher → feed worked. A fresh guest session read the public article. | Returning to the task offered Publish and Delete. Trying Publish again gave [409 after submission](duplicate.png). Give owners a View publication link. |
| Understand worker choices | Browser. Admin → Workers explained the pause. Resume released the queue. Recent assignments showed the selected worker and reason. | The task page has no direct route to filtered placement for an admin. A regular user needs only a safe summary. |
| Manage an account or provider | Code. Login, signup, current-session logout, provider creation and model editing exist. | No client action found for changing display name, signing out everywhere or editing an existing provider. Model editing exposes VRAM but omits RAM used in worker placement. |

## Recommended changes in screen order

### 1. Start with the task outcome

Keep the simple empty home. Ask what to do before selecting a pipeline.
Use a short purpose and the version together, for example “Plan a search ·
search_plan 1.0.0”. Distinguish planning from searching and a checked code
draft from running a program. Keep the current provider then model dependency.
Show the destination, reviewer and selected tools together above **Save draft**.
Reserve **Queue** for starting work. A user should be able to say what will
run and where the input goes without opening Task tip.

### 2. Make installation and use separate, visible actions

In the draft show **Use installed**, **Browse compatible** and **Add my own**.
For owner-only operations, deep-link directly to the right settings section
and preserve the draft. After installing, offer **Use in this task** with
the actual name and target step. Keep selection explicit. Show selected
items even when the section is collapsed.

Allow changing attachments before queueing, validating against the pinned
pipeline version. Explain why an item cannot be selected, including an
occupied input or size limit. On pipeline change, keep compatible choices
and show what would be removed. When Escape closed a filled form in Chromium,
reopening showed an empty title. Confirm discard or preserve unsaved input
in memory. Avoid storing private prompts in persistent browser storage.

### 3. Give every waiting or failed state a next action

- **Queued.** Show a short safe reason, its age and whether waiting will help.
  An admin can jump to task placement. Keep private worker and gateway details
  in Admin. Make the task ID easy to copy.
- **Failed.** Show the phase and the resource. For the reproduced case,
  “Scope from headings needs a line starting with #. Add a heading or remove
  the plugin.” Offer **Copy to draft** with valid selections preserved.
- **In review.** Label the revision, show the prior comment, load the current
  text and evidence, then enable decisions. Never let a cached previous result
  appear as the review target. See [B1 and C1](README.md).
- **Published.** Replace Publish with **View publication** and explain why
  Delete is unavailable. Avoid creating a publisher as a side effect of a
  duplicate attempt.

### 4. Close the gap between operations and setup

Put account-level actions on the avatar menu and link to account gateways.
Keep the workspace page focused on which grants apply here. On the admin page,
expose provider editing and the model RAM requirement. Explain which settings
belong to the operator. The current [credential hint](../../frontend/src/shared/i18n/en.json#L801)
points to the worker. Global credentials are resolved by Control. Personal
keys use OpenBao. The [admin model form](../../frontend/src/features/admin-models/ModelControls.tsx#L81)
does not submit the RAM field from the [API](../../backend/autolab/api/schemas/catalog.py#L44).

## Layout, interaction and verification

At 320 px, the tested settings sections, catalog, task list, task and publication
had no document-level horizontal overflow. At 390 px the cloud tabs wrapped,
the task form scrolled vertically and the catalog dialog was usable. At 1280 px
the result and step history were visible side by side. Keep the result and
review jump links. Move Archive and Delete into a secondary menu so the first
workspace actions focus on doing work. Check keyboard focus on return from a
nested dialog and the separate settings tab. Screen readers, touch hardware,
color contrast and a full accessibility audit were outside this walkthrough.

**Next usability check.** Give a new user three goals without naming controls.
Ask them to plan a search with a skill and plugin, change one resource after
saving, and identify which revision they are accepting. Give an operator a
paused queue and ask for the reason and the safe next action. Record the first
wrong turn, whether help was required, whether the right inputs were attached,
and whether the reviewer saw the actual current text.

## Documentation drift

- The [user guide](../USER_GUIDE.md#L255) still describes Ollama as the sole
  working provider. The [quick tour](../TRY_IT.md#L11) assumes an Ollama setup.
  The current selection and routing contract is in [Dispatch](../DISPATCH.md).
- The older [state entry](../../CURRENT_STATE.md#pipeline-format-2--local-no-deployment)
  says per-step preview is missing. **Accepted inputs and steps** now exists
  under Workspace resources. The feature is easy to miss behind two disclosures.
- The [first runtime drawing](../RUNTIME.md) explicitly describes the older
  deployment. Use the source diagram to discuss this branch. No live host
  state was inferred from either drawing.
- The [guide](../USER_GUIDE.md) describes exact evidence for every sentence,
  then explains the unsupported-sentence warning. [The engine](../../packages/engine/src/autolab_engine/work.py#L136)
  rejects a required-evidence result with zero cited facts. That check alone
  does not guarantee every sentence has a source. Keep the warning and make
  the promise precise.
