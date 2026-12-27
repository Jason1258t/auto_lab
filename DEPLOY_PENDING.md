# Waiting for deploy

Changes merged into `main` but not yet on the test server. Whoever has
server access deploys (the agent, when it has access). How: `DEPLOY.md`,
"Update" (`git pull` + `docker compose -f compose.server.yaml up -d
--build`; migrations run first, pipeline files sync at Control startup).

After a deploy: check the items below, then empty the list (keep the
header) and write the date in `CURRENT_STATE.md`.

Last deploy was PR #85 on 2026-12-26. See [CURRENT_STATE.md](CURRENT_STATE.md)
for the backup and checks. Migration 0014 is current. A live
`rofl_article` task from the web app still needs a check.

## Changes

| PR | What | Check after deploy |
|---|---|---|
| Worker broker and UX | Migrate 0014 to 0019 with stopped writers and a backup. Set up the registration token. | Verify Control, JetStream, worker isolation, provider, draft, queue, review, logs and cleanup. |

## Needs sudo (the author runs it)

- Limits for Ollama: `DEPLOY.md`, "Keep the server alive". Then check
  with a task on a 14B model.

## Previous evaluation

- The baseline container `autolab-eval` exited with code 0. The run
  used `deep_research 1.2.0` on `qwen2.5:7b` (medium) for six topics.
  Results are under `~/autolab/data/runs/deep-1.2.0-7b-baseline/`.
