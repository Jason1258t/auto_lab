# Waiting for deploy

Changes merged into `main` but not yet on the test server. Whoever has
server access deploys (the agent, when it has access). How: `DEPLOY.md`,
"Update". Use the site wrapper on home-server and keep its overlays.

After a deploy: check the items below, then empty the list (keep the
header) and write the date in `CURRENT_STATE.md`.

Last application deploy was [PR #90](https://github.com/Jason1258t/auto_lab/pull/90)
on 2026-12-28. Migration 0020 is live. See [CURRENT_STATE.md](CURRENT_STATE.md)
for the backup, image IDs and checks.

## Changes

| PR | What | Check after deploy |
|---|---|---|
| Research reuse | Migration 0021, method controls, forks | Verify private articles have no public method, public methods hide inputs by default, archive fork entry points, schema and counts. |

## Needs sudo (the author runs it)

- Limits for Ollama: `DEPLOY.md`, "Keep the server alive". Then check
  with a task on a 14B model.

## Previous evaluation

- The baseline container `autolab-eval` exited with code 0. The run
  used `deep_research 1.2.0` on `qwen2.5:7b` (medium) for six topics.
  Results are under `~/autolab/data/runs/deep-1.2.0-7b-baseline/`.
