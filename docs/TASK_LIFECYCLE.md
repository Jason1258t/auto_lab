# Task lifecycle and recovery

This is the contract for source migration 0019. See [delivery](DISPATCH.md),
[owner-managed tools](CLOUD.md) and [the database](database/README.md).
The previous [audit](audit-2026-12-27/README.md) records the cases behind these changes.

## From preview to decision

1. Read the newest `version_id` from the pipeline catalog. The web client sends
   it as `pipeline_version_id` on both input preview and draft creation.
   Omission keeps latest-version selection for older API clients. A different
   newest ID gives HTTP 409 `pipeline_changed`. Keep the text, refresh the
   plan and check which attachments still fit. API checks the file hash at preview and
   creation. Control verifies it again at execution. The draft stays pinned.
   For an existing draft, preview takes `draft_id` and the pinned
   `pipeline_version_id`. PATCH task with `resource_ids` replaces the
   selection atomically. Omission keeps it, `[]` detaches all optional
   items, null is invalid. The same compatibility rules apply on save.
   Any later state rejects changes to attachments.
2. Queueing checks the model and local plugin input. An empty headings result
   gives 422 `plugin_input`. Edit the draft and start a line with `#`.
   Hosted code runs only through the separate supervisor.
3. Control locks the task, verifies the run and creates a new Markdown file
   with an exclusive name. The `works` row identifies the task result. Each
   `work_revisions` row stores the text path, summary and creation time for
   that revision. One SQL commit makes the new pointer, per-revision sources,
   quotes and `in_review` status visible together. A failed SQL commit can
   leave an unreferenced file until task deletion. It cannot replace an
   earlier result. Back up files and PostgreSQL together.
4. `GET /api/v1/tasks/{id}` includes `work_revision`, `publication_id`,
   `allowed_actions`, `blocked_actions`, `failure_code`, `failure_resource_id`
   and `wait_reason`. Permissions are a snapshot. Each command checks again.
   Control returns a short scheduling reason over NATS. An unavailable
   observer yields `unknown`. `queued_at` records the last queue entry
   since 0019, including requeue after rejection or recovery. A draft can
   report the resource ID blocking queue before any step runs. A missing reason gives no timing guarantee.
5. Read `GET /api/v1/tasks/{id}/work?revision=2`. Without this parameter the
   server reads the latest revision. Only people with internal workspace
   access can read earlier revisions. A visitor sees the latest accepted
   work of a public workspace. Publication uses the final accepted work.
   A missing, blank or unreadable file gives 409 `work_unavailable`.
6. Send a decision to `POST /api/v1/tasks/{id}/reviews`. For example,
   `{"revision":2,"result":"rejected","comment":"Check the date."}`.
   The server checks status, revision and file under lock. A stale revision
   returns 409. An omitted revision or a blank rejection comment returns 422.
   Rejection starts another run and resets the interruption count. Acceptance
   closes the task. A unique key allows one decision per revision.

## Workspace changes

Workspace writes lock the workspace and refresh the actor's current roles
before locking any task. Control claims under the task lock. A running
claim blocks deletion. A delivery for a deleted task is acknowledged.

| Change | Effect |
|---|---|
| Remove member or leave | Clear their open assignments. Keep previous review authors. |
| Archive with queued or running tasks | HTTP 409 `workspace_busy`. Wait for completion or cancel, then retry. |
| Archive private | Keep the owner and gateway grants. Remove members and their open assignments. Disable containers. Unarchive to write again. |
| Archive public | Disconnect registered MCP servers first. Release ownership, remove memberships, clear open assignments and revoke workspace gateway grants. |
| Take a public workspace | Activate it under the new owner. Personal gateways require a new grant. |
| Withdraw an account grant | Its owner can revoke access after leaving or during archive. |

An archive is read-only for task edits, queue, review, publication, deletion
and resource changes. Admin moderation of an existing publication is separate.

## Recovery and retention

| State or event | Persistent effect |
|---|---|
| Cancel | Set the task and active calls to cancelled and reset running steps to pending in one transaction. |
| Lost worker | Reset interrupted steps, fail outstanding calls, count the interruption and republish while below the limit. |
| Failure | Keep step files for diagnosis. The task reports a stage or specific code, including plugin input, plugin availability, capacity, frame size and timeout. Copy to a fresh draft and check the suggested model, reviewer and resources. |
| Accept or cancel | Queue removal of the task directory, including snapshots and fetched pages. Keep all result revisions. |
| Delete task | Queue removal of step files and all result files, including legacy year/month paths. Published work still blocks deletion. |

PostgreSQL triggers merge cleanup requests in `task_file_deletions`. It has
no task FK so the request survives deletion. Control locks a batch, skips
live task guards, retries disk errors and removes completed requests.
The normal polling interval is at most 15 seconds. The API also attempts
immediate step cleanup on acceptance. LLM log removal uses `log_deletions`
separately. A stopped Control delays cleanup. A failed run keeps its files
until deletion. Back up or restore all stores as one installation.

## Upgrade notes

Drain the queue and stop writers. An active task in an old archive blocks
migration. Resolve it on the previous version before retrying. Back up
PostgreSQL and the data directory. Apply through 0019 and deploy matching web, API,
Control, workers and optional tool host. Existing files are linked as
revision 1. Accepted decisions are linked to that revision. Old rejections
keep a null revision because their original evidence may already be gone.
The migration removes grants for already released public workspaces and
clears stale open assignments. Previously completed ownership transfers
have no reliable grant history. Check those grants with their owners.
Downgrade refuses multiple revisions or pending work deletions. Restore
the backup to recover earlier grants or assignments.
