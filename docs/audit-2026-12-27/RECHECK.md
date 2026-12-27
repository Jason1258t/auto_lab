# Follow-up audit · 27 December 2026

**Local result.** The reproduced review, cancellation, archive and deletion
failures no longer occurred in the checks below. No new release blocker was
found in those paths after the corrections. The working tree includes the
local cloud and catalog changes on `feature/worker-broker` and migration
[0018](../../migrations/versions/0018_task_lifecycle.py). The base commit
`a29e7ce` alone lacks these changes. No server changed.

Read the [original findings](README.md), [task lifecycle](../TASK_LIFECYCLE.md)
and [delivery rules](../DISPATCH.md) together. The separate [UX walkthrough](UX.md)
still describes the earlier interface.

## Backend and storage

| Finding | Current behavior | Local check |
|---|---|---|
| B1, C1 | One immutable file per revision. SQL publishes the file reference, evidence and reviewable state together. Reviews require the displayed revision. | [Result tests](../../tests/test_reviews.py) cover rollback, missing text, stale decisions and public access to final evidence only. Two browser sessions exercised the full rerun below. |
| B2 | A workspace lock refreshes access before a task lock. Archive rejects queued or running tasks. Archived workspaces block task writes. | [Concurrent transactions](../../tests/test_worker.py) raced queue and rejection against archive in both orders. The loser saw `workspace_busy` or `workspace_archived`. [Publication](../../tests/test_publications.py) and review checks cover archived writes. |
| B3 | Delete refreshes the task under lock. A running claim prevents deletion. | [Both commit orders](../../tests/test_worker.py) preserved the running row or left no task to claim. |
| B4 | SQL queues file cleanup on acceptance, cancellation and deletion. Control retries independently of the runner. Only deletion removes results. | [Disk failure and retry](../../tests/test_reviews.py) cover merging cleanup requests and missing files. The browser run left both revisions after acceptance and the cleanup queue drained. |
| B5, C2 | Public release and takeover clear personal grants. Private archive retains them. Owners can withdraw their own grant. Removed reviewers lose open assignments. Historical decisions keep their authors. | [Gateway and membership tests](../../tests/test_tasks.py) and service checks cover transfers, removal and departure. No upstream credentials were used. |

## Control and worker

**W1.** A peer in the [worker suite](../../tests/test_worker.py) sent telemetry
every 50 ms over a real WebSocket without replying to a step. The test
committed cancellation without a broker event. Control released the job
within the 3.5 s test bound and another job completed. This is a local
threshold, not a network SLA. [Turn tests](../../tests/test_control.py)
also cover a slow generation and the independent timeout.

The recheck found a second issue. A cancelled hosted request could free
its provider slot while the upstream call was still in flight. Control
now releases the worker and keeps counting the request until completion
or timeout. The regression test holds a provider reply, checks both
counters, releases it and verifies that the cancelled call has no saved
response in SQL or the file log. Cancellation cannot recall a sent request.

**W2.** Missing pipeline and assembly failures report a task reason even
without a running step. A headings plugin with plain text now blocks queue
with 422 and leaves the draft editable. The [plugin tests](../../tests/test_workspace_cloud.py)
use a simulated busy host, then success, then recovery from a saved context.
They also check a host error with the resource ID. Only a temporary capacity
refusal before execution qualifies for the short retry.

**W3.** Control budgets 128 MiB of free worker RAM by default plus local
model requirements. Provider concurrency follows individual attempts.
A task still occupies a worker during quota waits. Delivery backoff reaches
30 seconds. The default third interruption ends the run. [Worker tests](../../tests/test_worker.py)
cover repeated loss, simultaneous demand and late writes. Dynamic templates
can still need all prior outputs. The frame limit remains 32 MiB.

A synthetic check encoded and decoded the prior outputs for the `write`
step of `research/2.0.0` in two fresh Python processes. Input included
256 fetched pages of 64 KiB each and one short synthesized section.

| Prior outputs | JSON bytes | Peak process RSS |
|---|---:|---:|
| All steps | 16,790,399 | 116.7 MiB |
| Referenced steps | 67 | 66.0 MiB |

This measures one selected field and process memory including imports.
Full WebSocket frames, model memory, real long runs and shared hosts need
separate measurements. Workers on one host may report the same free RAM.
Use a shared pool cap. Run one active Control. Limits apply per provider ID.
HTTP 429 cooldown and recent placement history live in memory.

## Client contracts and browser check

- **C1.** Two Chromium contexts signed in to the local app. Both opened the
  same `search_plan` task. One rejected A, then saw B before acceptance.
  The stale context received HTTP 409 `stale_revision` and refreshed.
  History was read-only. Accepting B exposed Publish. SQL held one rejected
  decision for revision 1 and one acceptance for revision 2. Both files existed.
  [UI tests](../../frontend/src/pages/task/TaskPage.test.tsx) cover a delayed
  result and a failed load.
- **C2–C3.** A cleared reviewer is shown as unassigned. Preview and creation
  send the expected pipeline version. A mismatch returns 409. The user can
  keep the text and check attachments again. Older callers omitting the ID
  still select the latest version.
- **C4.** Task detail reports actions, blocked reasons, publication, revision,
  failure and scheduling state. Every mutation rechecks permissions. The
  queue reason can be unknown when Control is unavailable. Routes load on
  demand. The 308.96 kB entry also preloads 459.01 kB of shared UI. The
  separate 558.18 kB scene still triggers the build warning. No device
  speed claim follows from chunk sizes.

The [UX recheck at 0019](UX-RECHECK.md) covers the remaining work from this pass,
including editing attachments in a saved draft,
discovering the next action after installation and distinguishing a configured
connection from a verified one. The browser check used an HTTP model fixture,
a real local API, Control and an outbound worker with file logs. It did not
assess first-time users or model quality.

## Verification and release

- Local PostgreSQL 14.21 and JetStream 2.15.4. `uv run --offline --frozen pytest -q -rs`
  passed 271 tests. Four skipped checks need Docker images, FastMCP, an
  external MCP request or MongoDB. Ruff and formatting passed.
- Alembic upgrade, metadata check and [migration tests](../../tests/test_migrations.py)
  passed, including a single-revision rollback. Normalized schema dumps and
  five seed tables matched a separate restore of the SQL snapshot. The
  diagram check matched 229 columns and 54 foreign keys. The SQL demo
  rolled back to zero tasks in a disposable database.
- Generated OpenAPI matched the client snapshot. `npm test -- --maxWorkers=2`
  passed 137 tests in 22 files. TypeScript, lint and Vite build passed.
  Six Fast Refresh warnings remain.
- Before deployment, follow [upgrade notes](../TASK_LIFECYCLE.md#upgrade-notes).
  An aborted SQL commit can leave an unreferenced file until task deletion.
  Cleanup cannot identify every file of tasks deleted before 0018. Backups
  are needed to recover overwritten text. Check old public transfers manually
  because grant history cannot be inferred.
- Still unverified on the target stack are PostgreSQL 17, NATS 2.11,
  Linux container isolation, live OpenBao, external tools and inference,
  multi-host contention and GPU load. No paid calls, CI or deployment ran.
