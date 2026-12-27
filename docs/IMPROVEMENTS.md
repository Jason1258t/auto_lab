# Improvements by area

Historical proposals from the single-worker design. Check [current delivery](DISPATCH.md)
and [task lifecycle](TASK_LIFECYCLE.md) before using this list.

Proposals for discussion. No migration, deployment or new product rule
is part of this review. P0 protects data or release quality. P1 improves
the current single-worker system. P2 depends on future scale.

## Storage

| Priority and observation | Change | Acceptance check |
|---|---|---|
| P0. worker/assemble.py writes Markdown before the DB commit. A failed rewrite can replace the old text while leaving old quotes. | Write a new immutable file, verify it, then commit its path and evidence together. Clean up unreferenced files after a grace period. | Interrupt before commit and after commit. Readers always see one complete text with the matching quotes. |
| P0. PostgreSQL holds paths and call IDs across multiple stores. | Pause writes for a backup. Include uploaded pipelines, data, PostgreSQL and the configured log store. Record versions and file hashes. | Restore into an isolated environment. Open an upload, work, quote and model call. Run the pinned pipeline. |
| P1. Failed tasks retain step files. Full prompts can contain private text. | Report disk use by age and task state. Agree retention separately. Reuse log_deletions for retries. | Dry run lists candidates. Active tasks and review evidence survive. Repeated deletion is safe. |

## Processing and evidence

- **P1.** Measure supported sentences, unique normalized source URLs and
  exact quote matches for each topic in quality/topics.yaml. Compare
  the same model, version and inputs. Report missing evidence separately
  from model failures. Keep a human check for unsupported interpretation.
- **P1.** Avoid refetching the same page within one task. Preserve the
  original URL, access time, exact text and quote offsets. Recheck URL
  and DNS rules on every redirect. Test two URLs with identical content
  and a page that changes between tasks.
- **P2.** Record the step inputs, model identity and pipeline hash with
  each reusable output. Change one input and verify only dependent
  outputs are invalidated. Never share private data across workspaces.

## Backend

- **P0.** The worker now guards each running task with an advisory lock.
  Before multi-host use, add a fencing token and check it on each write.
  Simulate a lost guard connection with an active remote call. Reject stale
  results even if they arrive after a replacement worker starts.
- **P1.** Put result and step file access behind a small interface for
  read, write and delete. Keep local disk as the implementation. Inject
  write failures in tests. Verify rollback and safe retry.
- **P1.** Add a contract suite for adapters for every new protocol.
  Check schema validation, timeout, cancellation, invalid JSON, usage
  and error mapping. Keep secrets out of logs. Run the same suite with
  FakeAdapter and the configured adapter.
- **P2.** Measure list query plans against larger workspaces before
  proposing indexes. Add cursor pagination and scoped search together.
  Verify stable results on equal timestamps and no cross-role leakage.

## Services and operations

Start with the [image actions](IMAGES.md). Then separate process health
from readiness. Expose a lightweight API check and worker heartbeat.
Show queue age, last successful step, free disk and pending log deletions.
Stop search in a test environment. Existing works must remain readable
and the worker must report a bounded error. Test a new environment on both
PostgreSQL 16 and 17 before changing the supported version.

## UX review

| Flow | Change in this working tree | Next check |
|---|---|---|
| Guest access | Public feed link, password visibility, larger inputs, book illustration | Measure guest discovery and keyboard completion |
| Navigation | Active route styling, wrapping tabs and narrow header | Test long names, zoom and screen reader order |
| Workspaces | Search loaded names and descriptions within a tab, clearable search and distinct empty results | Check large lists and whether users want filters retained on return |
| Failed reads | Retry on feed, workspace, task, work and workspace panels | Separate permanent permission errors from temporary failures |
| Running task | Count completed step rows including revisions | Explain waiting for a model separately from running a step |
| Reading | Jump to quotes and back to the text | Link each citation to its exact quote once stable anchors exist |

Chrome checks used mocked API responses at 320 and 1100 CSS pixels.
Automated component tests cover progress, retries, password visibility,
search and evidence links. No user study or live authenticated review
was performed. Admin, pipeline upload and review forms need a separate
walkthrough. The main JS bundle still exceeds Vite's 500 kB warning
threshold. Measure route loading before splitting admin and reader code.
