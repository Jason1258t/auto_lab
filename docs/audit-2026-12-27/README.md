# Science Room architecture audit · 27 December 2026

> Historical walkthrough before migration 0018. See the [follow-up audit](RECHECK.md)
> and the [UX recheck at 0019](UX-RECHECK.md) for current behavior and limits.

**Release recommendation.** Keep the current split between API, Control and workers.
Before a shared rollout, fix review consistency, cancellation, archive rules and the
delete race. A reviewer can approve a different text from the one on screen.
The [UX audit](UX.md) covers the paths users can reach and includes screenshots.

## Scope and evidence

This is a review of the local working tree on `feature/worker-broker` at
`a29e7ce`, including local changes for 0016, 0017 and the extension catalog.
That commit alone cannot reproduce this build. The local tracking ref for
`origin/main` was `29be4cf`. No server or deployment was inspected or changed.

The baseline is the December 26 requests for broker delivery, worker isolation,
provider selection, personal gateways, operations, workspace tools, containers
and the catalog. Older notes describe an earlier installation. Findings below
use **Observed** for local reproductions, **Code** for source analysis and
**Decision** for a policy that needs a product choice. P0 blocks reliable review,
P1 can cause lost work, unintended execution or stalled service, P2 affects
operation and growth. Proposed contracts below are recommendations.

| Requested behavior | What the local code delivers | Boundary |
|---|---|---|
| Durable task broker and events | API commits in PostgreSQL, then sends a JetStream job. Control checks the run and locks the task. API repairs missing jobs. | Job delivery can repeat. Events can be late or missing. See [dispatcher](../../backend/autolab/dispatch.py) and [broker](../../backend/autolab/broker.py). |
| Registered workers without DB access | The [worker](../../backend/autolab/worker/main.py) opens an outbound socket, sends samples and executes engine steps. [Compose](../../compose.server.yaml) gives it a token and no storage mount or backend env file. | Control owns persistence and placement. The trusted worker receives task content and previous outputs. The cloud host is a separate process with SQL read access. |
| Provider determines the model list | Both IDs travel in the request. The API checks the pair. A model FK determines the provider. [Placement](../../backend/autolab/control/placement.py) requires a matching endpoint only for explicit worker execution. | Remote models need no local GPU. NVIDIA and Sybil are provider choices using Chat Completions. They are not separate protocols. |
| Account gateways and shared limits | API writes keys through OpenBao. [Control](../../backend/autolab/control/llm_manager.py) checks personal grants and reads the key. Limits are per provider ID. | A second ID for the same upstream account has its own counter. HTTP 429 cooldown and recent placement history are in memory. |
| Explain and manage assignments | Admin and scheduler use the same comparison. Pause, resume, queue diagnostics, recent assignments and gateway load are present. | One active Control process. History holds 50 assignments. No durable history of why an older run was placed. |
| Tools in workspace settings and tasks | Skills, context, plugin manifests, approved and owner MCP servers, gateways, and the optional container host have distinct paths. | Built-in SearxNG is a direct search fallback. Agent profiles supply instructions. Only a catalog pipeline version can run. |

## Backend

### B1 · P0 · A review has no result revision · Observed with C1

[ReviewIn](../../backend/autolab/api/routers/results.py#L27) carries a decision and comment.
[add_review](../../backend/autolab/services/reviews.py#L39) locks the task and checks
`in_review`. A rejection and a successful rerun bring the same task back to this
state. The lock cannot tell which result the reader saw. [Assembly](../../backend/autolab/control/assemble.py#L37)
replaces the Markdown at the same path within a month, then replaces evidence and
commits. A failed DB commit could leave the old evidence beside new text. That
failure case is a code risk. [Reading a missing file](../../backend/autolab/services/works.py#L75)
also gives an empty string.

**Change.** Give each completed result a revision. Write a new immutable file,
then commit its pointer, evidence, revision and reviewable state together.
Return the revision with the text. Require it on review, compare under the task
lock and return a conflict on mismatch. Keep the existing provenance rules.
A missing file must block a decision and show a recoverable error.

**Acceptance.** Open revision A in two tabs, reject in one and complete B.
The other tab cannot accept A. A failed write or rollback leaves A and its
sources readable as a pair. A reviewer sees B before the controls become active.

### B2 · P1 · Archive does not stop new work · Observed

In a private workspace with an `in_review` task, archive returned 200. The task
page still offered both decisions. Reject returned 201, Control assigned the
task again and the fixture received two more calls. Deleting the task from
the archive returned 204. [Archive](../../backend/autolab/services/workspaces.py#L111)
removes memberships and disables containers. [Reviews](../../backend/autolab/services/reviews.py#L39),
[task deletion](../../backend/autolab/services/tasks.py#L345) and
[publication](../../backend/autolab/services/publications.py#L63) lack the same
archive guard as queue. Publication from archive was not exercised.

**Change.** Use the same active-workspace check for all new writes, under a
consistent workspace then task lock order. Preserve explicit unarchive and
take operations. Decide whether to refuse archive during active runs or drain
them first. Keep cancellation available while draining. Mirror this in UI actions.

**Acceptance.** Race archive against queue and reject. Once archive succeeds,
no new assignment starts, no task disappears and no review changes.

### B3 · P1 · Delete can remove a running task · Observed in two SQL sessions

Session A loaded a queued task through the service. Session B committed
`running` to simulate a claim. A then called [delete_task](../../backend/autolab/services/tasks.py#L345).
The row disappeared. The method checks the earlier object, unlike
[queue and cancel](../../backend/autolab/services/tasks.py#L309), which reload it
under lock. Use the same lock on delete. Test both commit orders. A winning
claim must produce a conflict on delete, and a winning delete must leave
a stale delivery harmless.

### B4 · P1 · File cleanup depends on the active runner · Observed

Cancel from review left three step files. Delete returned 204 and left
the same files and the work Markdown. A second cancelled task retained
its files too. [Cancel](../../backend/autolab/services/tasks.py#L330) updates SQL.
[Runner cleanup](../../backend/autolab/control/runner.py#L257) runs when an
active runner sees cancellation. A task in review has no active runner.

Record file cleanup in the same transaction as the change, following the
[log deletion queue](../../backend/autolab/control/executor.py#L63). Remove
intermediate files on cancellation and obsolete work files on deletion.
Keep result retention separate from intermediate output retention. Test
restart, repeated cleanup, deletion during cleanup and missing files.

### B5 · P1 · Personal gateway grants and transfer · Decision, code

A [grant](../../migrations/versions/0015_account_gateways.py#L19) belongs to the
workspace ID. Public archive releases the owner. Taking the workspace keeps
the ID. Neither operation clears the grant, and [model visibility](../../backend/autolab/services/gateways.py#L35)
depends on the grant and live account key. This is a question about who may
use quota after transfer. No real key or external request was used.

Recommend ending grants on public release and requiring the gateway owner to
opt in again. Explain this before archive. Test private archive separately,
including grants from editors. Preserve the account owner's ability to revoke
after leaving. Do not silently change existing grants before deciding the policy.

## Control and worker

### W1 · P1 · Heartbeats can keep a cancelled job in the pool · Observed

With a pool cap of one, a test peer registered over the actual socket and
sent telemetry every four seconds while withholding a step result. A normal
worker was available after resume. The API confirmed cancellation.

| Sample after cancel | Task 6 | SQL running | Occupied slots | Task 7 |
|---|---|---:|---:|---|
| About 2 s | cancelled | 0 | 1 of 1 | queued, pool_full |
| About 25 s | cancelled | 0 | 1 of 1 | queued, pool_full |
| After the fixture disconnected at 36 s and the next run finished | cancelled | 0 | 0 of 1 | in_review |

Step 0 of task 6 still had status `running` after disconnect. [Peer.listen](../../backend/autolab/control/remote.py#L45)
refreshes liveness from telemetry. [exchange](../../backend/autolab/control/remote.py#L62)
waits for the reply without its own deadline. [Cancellation](../../backend/autolab/control/scheduler.py#L314)
wakes a quota wait. [Recovery](../../backend/autolab/recovery.py#L11) considers only
running tasks. JetStream renewal is independent of step progress.

**Change.** Give worker turns a progress deadline separate from liveness.
On cancellation, stop new calls, request stop, bound the wait and close an
unresponsive session before reuse. Check DB state even if the event is lost.
Finish interrupted step and call bookkeeping when the task is already cancelled.
Track outstanding provider work separately until it ends or times out.

**Acceptance.** Repeat with a lost cancel event, a healthy but stuck peer,
a slow legitimate generation and a late reply. No stale writes, no active
step on a cancelled task, and the next eligible job starts within the agreed bound.

### W2 · P1 · Preparation failures have no user-visible cause · Observed

Attach the catalog plugin `scope-headings v1` to `search_plan`. Supply plain
text without a heading. Queue succeeded. [Plugin setup](../../backend/autolab/control/modules.py#L112)
raised `Plugin produced no context`. Control logged it. All three steps were
pending with null summaries. The [screen](failed.png) only said “The task failed.”
[The failure handler](../../backend/autolab/control/runner.py#L265) puts a reason
on a running step, which does not exist before execution or after the final step.

Persist a safe task error code, phase and affected resource ID even without a
running step. Show the correction and a way to copy the task into a draft.
Validate deterministic manifest inputs before queueing. Test bad input,
a stopped tool, a missing pipeline file and an assembly failure separately.

### W3 · P2 · Resource pressure and retry policy · Code

- [Placement](../../backend/autolab/control/placement.py#L29) uses 1 MiB as the
  RAM floor for backend inference. That avoids counting remote model memory
  but gives no budget for processing pages, Python or prior outputs. The
  [assignment](../../backend/autolab/control/remote.py#L94) sends accumulated
  outputs each step, with a [32 MiB frame limit](../../backend/autolab/wire.py#L10).
  Measure bytes and peak RAM on long runs. Add a worker execution budget and
  send only the dependencies a step requires. Keep model memory separate.
- A [pool and provider reservation](../../backend/autolab/control/scheduler.py#L246)
  lasts through fetch, search, generation and quota waits. This is conservative
  and can leave an endpoint idle. Measure per-phase wait before changing the
  cap. [Delivery retries](../../backend/autolab/control/executor.py#L171) use a
  fixed delay. Repeated disconnects can restart a job without a durable retry
  budget. Track repeated failures per run and surface a terminal reason.
- [Hosted plugins](../../backend/autolab/cloud_host.py#L120) reject overlapping
  calls to one plugin or a third concurrent plugin call. [Setup](../../backend/autolab/control/modules.py#L99)
  treats host failure as task failure, and invokes plugins again on resume,
  unlike the saved MCP context. Distinguish temporary capacity from invalid
  output. Test two tasks sharing one tool and recovery after a completed step.
  Docker behavior was not verified here.

## Client architecture

### C1 · P0 · A completed revision can display stale text · Observed

With two different fixture responses, the original task tab showed completed
revision steps, an active Accept button and the first text. Reloading showed
the second text. Compare [the open tab](stale.png) and [after reload](after-reload.png).
No stale acceptance was submitted.

[ReviewForm](../../frontend/src/features/task-review/ReviewForm.tsx#L29)
invalidates work immediately after rejection, while the old result is still
available. [Task polling](../../frontend/src/entities/task/model.ts) tracks task
status. [Work](../../frontend/src/entities/work/model.ts#L11) is keyed by task ID,
with a [10 second freshness window](../../frontend/src/app/providers/Providers.tsx).
[Review controls](../../frontend/src/pages/task/TaskPage.tsx#L44) use status and
role independently of the displayed version. Fetch by revision, label previous
text as history and disable decisions until the exact revision has loaded.
Test both instant and slow reruns, two tabs and failed result loads. Pair with B1.

### C2 · P1 · Removing a reviewer changes what the form appears to say · Observed

After assigning member 2 and removing them from the workspace, SQL and GET task
still reported reviewer 2. The [dropdown](removed-reviewer.png) displayed owner 1.
[Member removal](../../backend/autolab/services/members.py#L109) deletes memberships.
[The select](../../frontend/src/features/task-review/ChangeReviewer.tsx#L28)
offers only current people. With no matching option the browser shows the first.
Clear or explicitly reassign open reviews on departure. Show an unassigned or
unavailable state and preserve the authors of past reviews. Test removal,
voluntary departure, archive and retaking a workspace.

### C3 · P2 · The form can preview a different pipeline version · Code

The [catalog](../../frontend/src/entities/catalog/model.ts) caches versions for
five minutes. [Preview and create](../../backend/autolab/services/tasks.py#L186)
each resolve the latest version independently. A new import between them can
change what the user runs. Include the expected version ID in preview and
create. On a conflict, keep the input and ask the user to confirm the new plan.
This preserves the existing newest-version rule.

### C4 · P2 · Capability and action state are scattered · Code and browser

The client has generated API types and clear slices. A scan of 186 production
TS/TSX files found no upward or cross-slice imports in the checked static
alias imports. Types alone do not describe permitted actions. Workspace
rights, task actions, review and publication each calculate part of the state.
Return allowed actions, blocking reasons, revision and publication ID on task
detail. Keep authorization checks on every backend command. Split routes
after profiling the initial 879.54 kB JS chunk (270.65 kB gzip). The separate
scene chunk was 558.18 kB. No device performance benchmark was run.

## Verification and release order

1. B1 and C1 together. Add a browser regression with different texts and a stale-review API test.
2. W1, B2, B3 and B4. Run disconnect, concurrent transition and disk cleanup checks against real PostgreSQL and JetStream.
3. W2, C2 and the [draft and operations paths](UX.md). Resolve B5 before enabling personal grants across public transfers.
4. C3 and W3. Check a multi-host deployment, real gateway limits and the Linux container overlay before broad rollout.

Local checks used PostgreSQL 14.21 in a temporary cluster with separate app
and test databases, JetStream 2.15.4, migration 0017, FastAPI, Control, a
separate worker process, file logs, Chromium and a local HTTP model fixture.
The server Compose file targets NATS 2.11. This was not a version-matched deployment test.

- `uv run --offline --frozen pytest -q -rs` passed 249 tests. Four skipped
  checks covered Docker images, FastMCP, external MCP and MongoDB.
- Alembic upgrade and check passed. The generated OpenAPI JSON matched
  the checked-in client snapshot byte for byte.
- Vitest passed 135 tests in 22 files with two workers. TypeScript and
  Vite build passed. Lint reported six Fast Refresh warnings. Vite warned
  about chunk size.
- No production data, real inference, external search, live OpenBao, Docker
  execution, CI or deployment was used. The screenshots use disposable data.
