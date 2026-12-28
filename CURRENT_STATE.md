# Current state

Last updated 2026-12-28.

## Research comparison and trees deployed · PR #94

- Deployed `f6a3009` on 2026-12-28 at 21:37 UTC. The release tree
  matched `1f9f789`. Schema 0022 is live. API, Control and worker use
  `f5a6a381e14c` and the supervisor uses `4aeef6abfad9`. All four were
  running with zero restarts. Worker `local` reported in pool `default`.
- Backup `~/autolab-backups/20261228-pr94/backup-213422` passed checksum
  checks. The old API logged shutdown but Docker reported exit 137 for
  both the old API and idle worker after 90 seconds. Neither was marked
  OOM killed. Control and supervisor exited 0. No tasks were queued or
  running. Counts matched before and after the migration, with 15 articles,
  48 tasks, 31 revisions, 16 community releases and 152 quotes.
- Guest HTTPS checks covered 15 comparisons and 37 tree views across
  articles, accepted works and public labs. No live forks or derived
  studies existed yet. The 12 open articles had no recorded model calls.
  The three private articles exposed no method or usage. Chrome checked
  the article pair, tabs, swap and an archive. Served API types matched.
- [PR checks](https://github.com/Jason1258t/auto_lab/actions/runs/52389722307)
  and [main checks](https://github.com/Jason1258t/auto_lab/actions/runs/52390308901)
  passed. The PR had 295 backend passes and three skips. Locally 294
  passed and four skipped, including MongoDB. All 149 client tests passed.
  A disposable database passed downgrade and upgrade. Its schema matched
  the SQL snapshot and diagrams.

- Schema 0022 links new labs to their source article. Existing task
  origins and workspace forks form the other tree edges. The UI shows
  only branches the reader can open. It includes a parent comparison.
- Read-only comparisons show report edits, cited claims, quotes, sources,
  reader feedback and estimated usage. No additional inference is needed.
  See [research reuse](docs/REPRODUCTION.md) for limits and visibility.
- Local Chrome checked a three-generation family, a workspace fork,
  search, link selection, swapping, all three tabs and the direct link
  from an accepted task. Test widths were 320, 390 and 1250 pixels.
  Next, investigate why idle processes can outlast the stop timeout.
  Recheck branch navigation when the first public derivatives appear.

## Research reuse deployed · PR #92

- Deployed `ef445b3` on 2026-12-28 at 21:02 UTC with schema 0021.
  API, Control and worker use `a40f82ab1efe`. The cloud supervisor uses
  `8f5ab66d3048`. All four were running with zero restarts. Worker
  `local` reported in pool `default`. The queue was empty.
- Counts matched before and after the migration. There were 15 articles,
  48 tasks, 31 revisions, 16 community releases and 152 stored quotes.
  HTTPS checks covered 12 public methods and three result-only articles.
  All three private methods returned 404. The 14 accepted works in eight
  public labs had no shared input or shared resource text. The served
  OpenAPI paths and types matched the client. A guest browser checked
  both publication views and a public archive fork entry point.
  All write tests ran on disposable data.
- [PR checks](https://github.com/Jason1258t/auto_lab/actions/runs/52383851868)
  and [main checks](https://github.com/Jason1258t/auto_lab/actions/runs/52384334037)
  passed. The PR had 289 backend passes, three skips and 148 client passes.
  Locally, 288 backend tests passed and four skipped, including MongoDB.
  Chrome showed both matching and different output after two local drafts
  went through the worker and acceptance with a test model.
- The release tree for `ef445b3` matched `9afe069`. Both images were
  built on home-server. The previous API, Control and supervisor stopped
  cleanly. The idle worker exited 137 after the stop timeout without an
  OOM flag. No active tasks or hosted containers at cutover.
- Backup checksums passed in `~/autolab-backups/20261228-pr92/backup-205948`
  for PostgreSQL, workspace data, MongoDB, OpenBao and site settings.
  Previous images are `autolab:20261228-before-pr92` and
  `autolab-cloud-host:2e49311-20261228182344`.


- [Research reuse](docs/REPRODUCTION.md) covers accepted work, method
  sharing and workspace forks. A publication from a closed workspace is
  result-only. The reader can keep an independent copy and start a new
  study. Only public workspace forks can include shared skills and context.
- Architecture tests came first. PostgreSQL tests include a complete second
  worker run with a fake adapter and a newer pipeline version present.
  Chrome checks on local data cover both kinds of forks, input withdrawal
  and links back to the source. No inference requests went to live models.
- Next step for closer comparisons is an opt-in record of the model build
  and external source versions. A pinned pipeline cannot freeze either.

## Previous release · PR #90

- Deployed `d91a2bb` to home-server on 2026-12-28 at 18:39 UTC.
  [PR checks](https://github.com/Jason1258t/auto_lab/actions/runs/52356691063)
  and [main checks](https://github.com/Jason1258t/auto_lab/actions/runs/52357203042)
  passed. Python had 281 passes and three skips. All 145 client tests passed.
  The release tree matched `2e49311`. That release used migration 0020.
- API, Control and worker run image `e33d8cf8601b`. DNS failures interrupted
  the first app build and the supervisor build. The app built on retry.
  The supervisor uses `effaa39de1f4`, built from the installed supervisor
  image and the new backend. Its Dockerfile, lockfile, engine and dependency
  definitions were unchanged. Compared all backend Python files in both
  images with Git. Kept the HTTPS, OpenBao and cloud overlays and the
  server's local Mongo log rotation settings.
- No active tasks or hosted deployments at cutover. Docker reported exit
  137 after the stop timeout for the old API, worker and supervisor.
  No OOM flag. The API logged a completed shutdown. Monitor disk latency
  and intermittent network access. The new processes had zero restarts.
  Worker `local` reported in pool `default`. The queue was empty.
- Backup checksums passed in `~/autolab-backups/20261228-pr90/backup-183423`
  for PostgreSQL, data, MongoDB, OpenBao and settings. The previous app
  is tagged `autolab:20261228-before-pr90`. The previous supervisor is
  `autolab-cloud-host:986dded-r1`. No restore or off-host copy was tested.
  Counts stayed at 48 tasks, 31 work revisions, 15 publications, 152 quotes
  and 16 community releases.
- HTTPS checks read every article and matched the live API to generated
  types. All 15 articles have quotes (26 total). Search by quote worked.
  Found eight public labs including two archives. Chromium verified guest
  search, the article view, archive navigation, the mobile quote filter and
  the community sign-in requirement. Rating writes, profile publication
  and adaptation tests used local data only. No live model calls.

## Open research and community · migration 0020

- Tests first in `tests/test_open_research.py`. Engine and worker imports
  stayed separate from publication services. The first run exposed four
  missing API contracts. The catalog also showed profiles that the
  personal library could not save.
- Search now runs before pagination in the feed, publisher pages,
  workspace lists, works and both libraries. Public archives use the
  existing free scope. Guests can read accepted work and sign in to take
  a lab. A reader can replace or remove a rating. Ranking uses average,
  vote count and publication date. Evidence search excludes older revisions.
- Community supports exact release links, private adaptations with
  attribution and agent profiles installed as skills. Public workspaces,
  publications and signed-in packages keep separate access rules.
- Compared SQL snapshot and diagrams with migrated PostgreSQL. Chromium
  checked 55 local sample articles, archive reading, a quote match beyond
  the first page, sign-in, rating changes and agent publication. 145
  frontend tests passed. See the release record above for live checks.
- Next measure query time with a larger evidence corpus. Consider full
  article text indexing and a moderation policy for package reports.
  A reader rating measures opinion. It does not verify a claim.

## Personal keys and workspace tools on home-server · 28 December

- Server checkout `986dded`, migration 0019. The app still runs the PR #87
  release. [Deployment](DEPLOY.md) now uses the private site wrapper.
  Keep the site overlays on upgrades. The old browser URL redirects to
  Tailscale HTTPS on port 10443. The API listens on loopback behind the
  proxy. Cookies are secure. The certificate timer runs daily.
- OpenBao 2.7.4 runs with private TLS, persistent Raft and a local static
  seal key. This is one host and one recovery operator. The initial root
  token was revoked. Service token renewal runs every six hours. Daily
  snapshots stay on the same host for 14 days. The store reopened after
  restart. Checked separate writer and reader permissions, wrong binding
  rejection and deletion. Over HTTPS a disposable account created,
  rotated and erased a dummy provider key and registered and removed a
  bearer-authenticated MCP resource. No paid provider request was made.
- Control used a registered Cloudflare Docs MCP tool and returned two
  results. The API reported both attempt and response times. On this host
  Control uses IPv4 DNS answers because outbound IPv6 was unavailable.
- The cloud supervisor has read-only access to the required deployment
  rows and columns. It connects to a dedicated KVM guest. No application
  container has the main Docker socket. All workspace owners can use
  Python 3.13, Uppercase and FastMCP notes. See [tool limits](docs/CLOUD.md)
  and the [deployment diagram](docs/RUNTIME.md). The VM shares its guest
  kernel across workspaces. Its disk overlay is temporary.
- The HTTPS API ran a prepared plugin, custom Python plugin, prepared
  FastMCP context, Python MCP context and Python MCP search. All five
  worked again after a supervisor restart. Verified calls from Control
  and tested the key form, MCP form and two tool calls in Chromium.
  Stopped and removed the test deployments, workspaces and accounts.
  The worker was live and the queue was empty. Verified the 128 MiB
  memory limit, CPU quota, process limit, loopback-only network and
  disabled privilege escalation. Guest swap is absent.
- During setup the server disk was slow. Cold FastMCP import exceeded
  the call timeout. The supervisor now imports it at startup. Flush the
  guest before saving a new disk and verify file contents after boot.
- Next: test off-host recovery with matched backups and monitor disk
  pressure and cold starts. Verify provider discovery and inference with
  a real account key when the owner chooses a provider.

## Deployed worker broker, workspace tools and task UX · PR #87

- Deployed `e020632` on home-server on 2026-12-27. The API, Control
  and worker use the same image `e96b689421cd`. CI passed on the
  [PR](https://github.com/Jason1258t/auto_lab/actions/runs/52083179913)
  and [main](https://github.com/Jason1258t/auto_lab/actions/runs/52083448299).
  Python passed 273 tests with three optional skips. The client passed 141.
- Rehearsed 0014 through 0019 on a temporary PostgreSQL 16 copy.
  No queued or running tasks at cutover. The old API logged shutdown
  but Docker reported exit 137 after the stop timeout, without an OOM
  event. Backup checksums passed for PostgreSQL, data, MongoDB and the
  environment in `~/autolab-backups/20261227-pr87`. Rollback needs that
  backup, source `29be4cf` and the old API and worker images tagged
  `autolab:20261227-before-pr87-api` and `autolab:20261227-before-pr87-worker`.
- [Running stack](docs/RUNTIME.md) includes one worker in the default pool.
  It mounts a read-only token and has no storage network. Control retried
  twice while the API provisioned the first JetStream consumer. The queue
  then worked without operator intervention. SearxNG returned results.
  OpenBao, hosted tools and external MCP are outside this live check.
- Chromium created private tasks through an SSH tunnel to the deployed app.
  Local Ollama ran `qwen2.5:3b`. Search planning produced two revisions.
  A stale review returned 409 and revision 2 was accepted. Satire waited
  for capacity, ran and was accepted. Both tasks had readable MongoDB logs.
  A separate draft blocked queueing until the headings input was corrected.
  Live API paths and schemas matched the client. All 15 public articles
  returned text.
- Removed the test account and private data after verification. Control
  cleaned the result files and 21 MongoDB call logs. Both cleanup queues
  drained. Counts matched the backup, including 48 tasks, 31 works,
  26 reviews, 15 publications, 107 sources, 152 quotes and 1059 call logs.
- Watch external search availability. One repeated query returned HTTP 200
  with no results during upstream timeouts. The same query returned five
  usable links through the engine client on retry. Several upstream engines
  reported limits or denied access. Check this before a research demo.

## Client and UX recheck · local source at 0019

- [Recheck with screenshots](docs/audit-2026-12-27/UX-RECHECK.md),
  [user guide](docs/USER_GUIDE.md) and [upgrade](docs/TASK_LIFECYCLE.md).
  The entries below describe earlier states. No CI or deployment.
- Drafts start with a goal. Catalog installation and use are separate.
  Authors can change attachments before queueing. The API validates the
  full selection against the pinned version in one transaction. Invalid
  plugin input includes a correction. Queue details link admins to placement.
- The avatar groups profile, personal gateways and sign-out controls.
  Workspace settings show grants. Admins can edit providers. Migration
  0019 adds queue entry, MCP attempt and response times. Older unknown
  times stay empty. Configuration checks do not verify remote services.
- Local tests passed on PostgreSQL 14 and JetStream 2.15 with 272 Python
  tests, four skips and 141 client tests. Chromium used a local model
  fixture. A paused queue briefly lacked a reason under load. A repeat
  showed the pause. Next check diagnostic latency on the target stack,
  configured tools, touch and screen readers, then first-time user tasks.

## Task lifecycle and follow-up audit · local source at 0018

- [Follow-up audit](docs/audit-2026-12-27/RECHECK.md) and
  [lifecycle and upgrade](docs/TASK_LIFECYCLE.md). These changes include
  the earlier local work at 0016 and 0017. No deployment or CI run.
- Each result revision keeps its text and evidence. Review requires the
  revision on screen. Only the latest result can receive a decision.
  The client checks pipeline versions and uses server action and wait states.
- Archive requires an idle workspace. Public release revokes personal
  gateways. Private archive retains them. Departures clear open assignments.
  Task deletion checks the current claim. Control retries file cleanup.
- Control checks cancellation without events, bounds each worker turn,
  counts interruptions and tracks outstanding hosted requests separately.
  Plugin input checks, saved context and task failure codes cover preparation.
- Local tests passed on PostgreSQL 14 and JetStream 2.15 with 271 Python
  tests, four skips and 137 client tests. Two Chromium sessions used an
  HTTP fixture. Before rollout, back up data and check older transferred
  grants. Rehearse on the target stack with live services and Linux workers.
  See [UX](docs/audit-2026-12-27/UX.md) for separate usability work.

## Historical architecture and UX audit · before 0018

- [Backend, Control, worker and client findings](docs/audit-2026-12-27/README.md)
  and [user paths with screenshots](docs/audit-2026-12-27/UX.md).
  No application or schema changes. The audit includes the local cloud and
  catalog work. The older deployment notes below describe separate builds.
- First, bind review decisions to the displayed result revision. A rerun
  showed the old text with Accept enabled until reload. Also fix cancellation
  with live telemetry, archive writes, concurrent deletion and file cleanup.
  Decide how to handle active tasks at archive and personal gateway grants
  when a public workspace changes hands.
- Local PostgreSQL and JetStream checks passed 249 Python tests with four
  skips and 135 frontend tests. Chromium used the real local API, Control
  and worker with a fixture model. No live gateway, Docker or server checks.

## Extension catalog · local branch, no deployment

- [Library → Catalog](docs/EXTENSION_CATALOG.md) includes five adapted
  skills, three agent profiles, three built-in manifest presets and one
  external MCP search. Owners and editors can also install matching
  instructions from a draft. Profiles are step-scoped skills. No agent
  delegation, automatic package installation or change to migration 0017.
- Passed 14 offline catalog tests, one live Cloudflare Docs search through
  Control with the registration lookup replaced, and 25 targeted UI tests.
  TypeScript and Ruff passed. Lint retains Fast Refresh warnings. The
  combined research test used a fixture model, web and MCP responses.
  No new database, Docker, browser, CI, deployment or model run here.
- Next, test owner registration through a disposable database and the
  intended host network. Recheck the remote tool before release. Its
  service version can change independently of the Git source.

## Workspace containers · local branch, no deployment

- The working agreement below now requires documentation and checks for
  schema and product changes. The general advance approval step is removed.
- [Workspace containers](docs/CLOUD.md) add migration 0017 and a private
  Unix socket between API, Control and the optional cloud host. The owner
  can save Python code or select a reviewed local image, start, stop,
  test and remove unused tools under Settings → Containers. The code
  stays out of resource lists, drafts and worker payloads.
- A hosted MCP process serves a single search or context tool over stdio.
  Each manifest v2 plugin call gets a new container. The host checks
  workspace ownership, image grants and start generation. Archive stops
  the tools. Public release clears the owner binding. A failed MCP server
  needs manual restart. No network, host mounts or credential injection.
- Run scripts/cloud-dev.sh with explicit workspace IDs for development.
  The Linux overlay is optional. Only the supervisor has engine access.
  Provide a dedicated engine and a limited SQL login before enabling it.
  The server, remote MCP, CI and model inference were not used.
- Local checks passed with 245 Python tests including the opt-in Docker
  test, 127 frontend tests in a serial run, Ruff, frontend build and
  type checks. Lint and build retain the existing Fast Refresh and bundle
  warnings. The schema demo passed with 219 columns and 51 foreign keys.
- Chrome at 320, 390 and 1280 px exercised Python plugin and search
  deployment, sample calls and a research draft. Control resolved both
  tools for that draft. Two workspaces had isolated MCP processes.
  Cross-workspace calls failed. Checked restart, timeout cleanup, the
  prepared plugin image, the supervisor image build and Compose config.
- After Docker Desktop recovery, rebuilt the [prepared FastMCP
  image](docs/CLOUD.md#prepared-fastmcp-image) with MCP 1.30.0. Verified
  initialization, tool discovery, two calls, the default 128 MiB limit,
  network isolation and cleanup. The focused run passed eight repository
  tests and one temporary integration test. The latter used the workspace
  API, a disposable PostgreSQL database, the cloud host and the Control
  context reader. Calls from a different workspace failed. All temporary
  images and containers from the checks were removed.
- Next, verify the Linux overlay with a dedicated engine and a sandbox
  runtime before opening access to other users.

## Workspace cloud · local branch, no deployment

- Open **Settings** on an active workspace or select setup at creation.
  The owner can edit the name and description there. Owners and editors
  can create skills and context, copy library items and manage their own
  API gateway grants. A new task can install a copy without closing the
  draft. Selecting the copy is separate.
- [Workspace cloud](docs/EXTENSIONS.md#workspace-cloud) groups the existing
  workspace resources, API grants and tools. Control runs manifest v1
  plugins locally and resolves approved or owner-registered MCP tools.
  Only the owner can install plugins and connect MCP. Default search
  still uses SearxNG directly. The shared catalog uses MCP_MODULES on
  control. Set public to true only for installation-wide tools.
- Migration 0016 adds workspace_mcp_servers and the plugin kind. Use
  matching API, control and web builds. Owner-supplied endpoints need
  public HTTPS and the Streamable HTTP search or context contract.
  Bearer tokens use the existing OpenBao writer and reader roles.
  Container hosting is separate in 0017. MCP OAuth remains open.
- Passed 241 Python tests including quality and 126 UI tests. Ruff,
  TypeScript, lint and build passed with existing Fast Refresh and
  bundle warnings. The database demo passed with 213 columns and 49
  foreign keys. Disposable OpenBao verified gateway and MCP bindings.
  Local FastMCP used a test transport. Chrome used real FastAPI,
  PostgreSQL, control and JetStream with a fixture catalog. Checked
  320, 390 and 1280 px. Drafts pinned a skill, plugin and search module.
  No external model or remote MCP calls, CI, image build or deployment.
- Next, verify a trusted HTTPS MCP service with the operator's network
  limits and an isolated token. Registration checks the address.
  Authentication and the response contract are checked at invocation.

## Admin worker operations · local branch, no deployment

- Admin → Workers (`/admin?tab=workers`) refreshes every five seconds.
  Inspect heartbeats, free RAM, optional VRAM, CPU, pool slots, JetStream
  deliveries, gateway slots, rolling request counts and retry delays.
  Pause or resume a worker without cancelling its active job. Pauses
  persist in `DATA_DIR/worker-pauses.json` across control restarts.
- Search active tasks by ID. Queue diagnostics use the admission code
  and check the exact JetStream subject. Running tasks show the actual
  comparison at assignment. The last 50 assignments and up to 100
  disconnected workers stay in control memory until restart.
- [Worker operations](docs/DISPATCH.md#worker-operations) uses private
  request/reply through NATS. Only admins have access through FastAPI.
  The panel omits task content and private gateway names, URLs and keys.
  Update web, API and control together. Migration 0015 still applies.
- Passed 236 Python and 122 frontend tests, Ruff, Alembic check, typecheck,
  lint and frontend build. Existing Fast Refresh and bundle warnings remain.
  Chromium checks used fixture data at 375 and 1280 px. A separate worker
  process stayed paused with a job waiting in JetStream, then ran three
  steps to review after resume. The admin API showed the reason, recorded
  choice and two calls to a local HTTP fixture. PostgreSQL, JetStream and
  MongoDB ran in temporary containers. No external inference, image
  build, CI or deployment.
- Next, verify worker admission and quota visibility across hosts with
  operator limits and real traffic. The history is a short diagnostic
  window. Long-term storage of decisions remains open.

## Workspace provider selection · local branch, no deployment

- The workspace task form selects a provider first. The model list uses
  that provider ID and includes only available models. The same controls
  work on draft edits. Only task editors see the current provider and
  model names on the task page while the workspace has access.
- Task creation now requires `provider_id` and `model_id`. Send both to
  change the selection on a draft. The API checks workspace grants and
  rejects mismatched IDs. The model FK still determines the provider.
  There is no schema change after 0015.
- Control handles all provider protocols by default. A worker can run
  with no provider endpoint, GPU or provider key. Explicit worker-side
  placement matches provider ID, protocol and model. This replaces the
  previous Ollama-specific message and single model list. Personal keys
  stay behind control. Deploy API, web, control and worker protocol v2
  together. See [settings and upgrade notes](docs/DISPATCH.md#provider-selection-and-placement).
- Passed 230 Python tests including quality and 120 UI tests. Typecheck,
  lint and build passed with existing Fast Refresh and bundle warnings.
  A worker without provider endpoints or GPU telemetry completed all
  three search_plan steps through a simulated remote Ollama API with a
  catalog requirement of 99,999 MiB VRAM. Separate tests used simulated
  NVIDIA and Sybil responses and a worker-side compatible chat adapter.
  No live model traffic, image build, CI or deployment.
- Next, verify the provider catalog, limits and worker telemetry on a
  private multi-host installation with the intended endpoints.

## Earlier registered workers and private control · protocol v1

- This replaces the direct worker storage access in the earlier delivery
  entry below. Keep migration 0015. Start API, one `autolab-control`
  and one or more `autolab-worker` processes from the same revision.
  [Set up registration and limits](docs/DISPATCH.md) before upgrading.
  The API and control share PostgreSQL, data and the log store. Control
  owns JetStream consumers, claims, evidence assembly, MCP and hosted
  model calls. The OpenBao reader moved to control.
- Workers register with per-ID, per-pool token files. They execute
  engine steps, fetch pages and run the local Ollama adapter over an
  outbound WebSocket session. Server Compose isolates worker networking
  and removes the backend env file, data mount and vault credentials.
- `uv run autolab workers` shows current telemetry and assignments.
  Control reserves pool and provider capacity, checks model requirements,
  ranks idle workers and enforces rolling request limits and HTTP 429
  delays. Each task stays on its selected model. Control checks the run
  before saving results. A disconnect requeues interrupted work.
- Local checks passed 225 Python tests including quality, Ruff, lock,
  Alembic check, public OpenAPI comparison, Compose configuration and
  OpenBao role separation. Tests include duplicate registration, worker
  loss during inference, stale results and a simulated NVIDIA 429.
  A separate worker process with no backend environment ran all three
  search_plan steps through real FastAPI, JetStream, control, PostgreSQL
  and MongoDB. The task reached review with two logged responses from
  a local Ollama HTTP fixture. No live model or GPU test, CI or image build.
- The registry and 429 delays live in memory. RPM history comes from
  recent call starts. A retry can occupy a slot during a wait. Shared
  hardware needs an operator pool cap. External calls can repeat after
  interruption. Next, rehearse a multi-host rollout with TLS and real
  GPU telemetry, then measure queue latency under mixed provider load.

## Earlier worker delivery and personal gateways · before private control

- Based on main 32d0328. [Dispatch and setup](docs/DISPATCH.md) describes
  JetStream, shared pool limits, repair, the event stream and OpenBao.
  Start API and workers together. The default pool has one slot.
  `uv run autolab queues --watch` shows pool load and retained events.
  Browser polling is unchanged. SQL claim tests remain for the course.
- Migration 0015 adds account_gateways and workspace_gateways. The owner
  connects a gateway to workspaces they own or edit. Task editors see
  linked models. Each call checks the grant and reads a bound key from
  OpenBao. Global providers still use worker configuration. The API has
  a separate writer policy. Use HTTPS or localhost to submit keys.
  An older API could expose private models. Never mix releases.
- Local disposable PostgreSQL, MongoDB and JetStream checks passed 218
  Python tests including quality. The DB demo verified SQL and seed
  parity, 208 columns, 47 foreign keys and six tests. OpenBao reader
  and writer checks passed. The integrated run stopped NATS, queued a
  task via FastAPI, restarted NATS and reached review, revision and done.
  It used real OpenBao and a simulated chat response. Public NVIDIA and
  Sybil catalogs responded. No live inference or real provider key.
- All 119 UI tests, typecheck, generated client, lint and web build
  passed with existing Fast Refresh and bundle warnings. Ruff, Compose
  config and imports with production dependencies passed. Image build
  interrupted by low disk space. Docker Desktop recovered. No CI run.
- Next, build the image with sufficient free space and rehearse a rollout
  on a private HTTPS installation with separate vault policies. Check
  lost-session fencing before multi-host use. Status events are diagnostic
  and can be missed. Broker delivery can repeat interrupted model calls.

## Particle drawings · PR #85

- Deployed `d9fe685` on home-server on 2026-12-26. CI passed on the PR
  and main. Only the API container changed. Image `5b5960398d0b` adds
  the new web files to `33e7db917fd9`. The running worker kept that
  earlier image and its start time. Task 48 was running during the update.
- Rollback image `autolab:20261226-before-pr85` and previous HTML in
  `~/autolab-backups/20261226-1719-particles-pr85`. No migrations.
  Revision 0014, 48 tasks, 30 works, 15 publications, 19 pipeline
  versions and the pipeline list checksum stayed the same.
- The host had high disk wait and HTTP timeouts before the update.
  After startup, live HTML, JS and CSS matched the release checksums.
  Chromium checked the robot on Home, pointer scatter and return,
  both themes at 1600 px and page width at 390 px.

- Both layouts share [seven particle drawings](frontend/DESIGN.md#particle-drawings).
  Half of page visits show one or two drawings. Canvas 2D handles shaded
  sand, drift, pointer scatter and return. No new dependency, API or
  schema change.
- Passed 121 frontend tests, TypeScript, lint and the production build.
  Existing Fast Refresh and bundle size warnings remain. Local Chromium
  used simulated API responses at widths from 320 to 1500 px. Checked both
  themes, reduced motion and pointer response.
- Next, check motion and battery use on a low-power device.

## Task scenes, help and empty states · PR #83

- Deployed `158f1a7` on home-server on 2026-12-26. CI passed on the PR
  and main. API and worker use image `33e7db917fd9`. The queue was empty.
  Migration 0014, 47 tasks, 30 works, 15 publications, 19 pipeline
  versions and the pipeline list checksum stayed the same.
- Backup `~/autolab-backups/20261226-100150-before-pr83` and rollback
  tag `autolab:20261226-100150-before-pr83` are on home-server. Verified
  the two dumps, settings and file archive. HTTP assets matched the image.
- Chromium checked public labs, search reset, the missing page, Library,
  draft 47, review 42 and the review link on the server. Opened Task tip
  by keyboard and checked the dialog down to 320 px without submitting.

- The [route audit](frontend/DESIGN.md#illustration-audit-december-2026)
  covers the workspace, library, reading, editor and task views.
  Task tip uses the selected pipeline and available resources. The task
  desk follows the seven existing statuses, step history and active calls.
  The progress bar counts completed steps. It makes no time estimate.
- Added illustrated headers, empty sections, filter reset and missing
  page links. No changes to the API, worker, dependencies or schema.
- All 118 UI tests passed with two workers. Lint and the production
  build passed with existing Fast Refresh and bundle size warnings.
  Local Chromium used simulated API responses for all seven statuses,
  permissions and empty lists. No model was run. Next, check a real
  transition during an ordinary run on the test server.

## Research in focus and account desk · PR #81

- Deployed `54ec784` to home-server on 2026-12-26. CI passed on the PR
  and main. The API and worker use image `07350e21a90c`. The queue was
  empty. Revision 0014, 31 tasks, 19 works and 7 publications remained.
  The pipeline list did not change.
- Backup `~/autolab-backups/20261226-091319-before-pr81` and rollback
  tag `autolab:20261226-091319-before-pr81` are on home-server.
  Verified checksums for both database dumps, files and settings.
- Live HTML, CSS, JS and both desk renders matched the image. OpenAPI
  matched the client. Chromium checked four distinct topics on home,
  all seven publications in both layouts, an article, its publisher,
  WebGL login, theme switching and mobile signup at 320–1366 px.
  The first load timed out over Tailscale. A retry with a longer
  timeout passed. Check cold loads on slow connections next.

### Research in focus

- The guest home page leads with up to four illustrated publications.
  Members still see their workspace first. The newest publication leads.
  The remaining places favor different cover topics among the latest
  twelve, then repeat topics if needed. The API has no readership data.
- Summaries in the feed and on publisher pages include small topic
  illustrations. Compact remains text only. No API or schema changes.
- All 105 UI tests passed with two workers. TypeScript, lint and build
  passed with the existing Fast Refresh and bundle size warnings.
  Checked the production build in Chromium using sample publications,
  both themes, 320–1366 px, long titles and one to four featured works.

### Account scene and research lists

- Login and signup share a full-height form pane and a 3D desk with
  an empty chair. Three.js loads separately on wide screens. The desk
  uses local time, theme colors and reduced motion. Two local renders
  cover phones and browsers without WebGL. No external assets or API changes.
- Publications and workspace works use rows with dividers. The feed
  and publisher pages offer Summaries and Compact. Existing `view=list`
  links open Compact. Search still includes hidden descriptions.
  Topic illustrations remain on detail pages and in the publishing preview.
  Shared controls have smaller corners, clearer borders and field hints.
- Local checks passed for 99 UI tests with two workers, TypeScript,
  lint and build. Six Fast Refresh warnings remain. Vite flags the app
  and the lazy scene chunk. Browser checks used sample publications
  and a signed-out session. Next, check frame rate and
  input latency on a low-power device.

## Science Room identity and topic covers · PR #79

- Deployed `cd0e601` to home-server on 2026-12-26. CI passed on the PR
  and main. The API and worker use image `33d24a510f69`. The queue was
  empty. Revision 0014, 31 tasks, 19 works and 7 publications remained.
- Backup and rollback image tag on home-server use the same name,
  `20261226-084704-before-pr79`. The backup is under `~/autolab-backups`.
  Verified checksums for both database dumps, files and settings.
- Live checks matched OpenAPI to the client and HTML, CSS, JS and both
  SVGs to the image. Chrome at 320, 390 and 1366 px checked the home
  page, all seven covers in both feed layouts, an article, the publisher
  page and login. Publication preview was tested locally only.

- The product name is Science Room. The app header, sign-in pages,
  favicon, API title, user agent and guides use the new identity.
  The logo and lettering are SVG paths. Technical names, the theme
  preference key, URLs and stored data stay compatible with AutoLab.
- Work cards and publications use 16 SVG illustrations. The browser
  matches English and Russian words in the title and description or
  summary. The publishing form previews the same cover. A document
  is the fallback. No model calls, image service or schema changes.
- Local checks passed for all 91 UI tests, types, lint, build and Ruff.
  Chrome displayed the production build with a copy of the seven public
  entries at 320 and 1366 px. Both themes and the grid and list layouts
  were checked. The existing lint and chunk size warnings remain.
- Next, check more titles with authors and extend the keyword tests
  when the selected illustration misses the subject.

## Scientific community redesign · PR #77

- Deployed `82b3bcf` to home-server on 2026-12-26. CI passed on the PR
  and main. The API and worker use the same image (`b1a6223be827`).
  Migration 0014 stayed in place. The queue was empty. Pipeline versions
  stayed the same. Counts still match (31 tasks, 19 works, 7 publications).
- Backup on the server in `~/autolab-backups/20261226-003216-before-pr77`.
  Verified checksums for PostgreSQL, MongoDB, files and settings. Kept
  the old image as `autolab:20261226-003216-before-pr77`.
- Live checks passed. The HTML, JS and CSS match the image. OpenAPI
  matches the client schema. Guests get 401 on the input preview.
  Chrome at 390 and 1366 px covered the home guide, publication list,
  article, public labs and the sign-in redirect. Signed-in tests ran
  locally. The deployment checks did not submit tasks.

- Home now shows public research and a short interactive guide for
  guests. Members can switch workspaces and start a draft. Workspace
  lists moved to `/workspaces`. Old scope links still work. Guests
  can use `/labs` to browse public workspaces.
- See the [design system](frontend/DESIGN.md) and [tour](docs/TRY_IT.md).
  The reader supports larger text and an outline. Publications have
  grid and list views. Search runs on loaded pages. Workspace tasks have
  status filters, live refresh and a separate step log on large screens.
- New read-only input preview for task editors. A library copy can use
  a pipeline input name. The task form shows compatible resources and
  the steps that read them. Saving checks the latest version again.
  Updated OpenAPI and client types. No schema or access rule changes.
- Local tests passed on disposable PostgreSQL 17 and MongoDB 8.2.
  201 backend and engine tests, 8 quality checks and 68 UI tests passed.
  Ruff, TypeScript, lint and build passed. Vitest uses up to four workers
  locally and two in CI to avoid jsdom startup timeouts. Six Fast Refresh
  warnings and the Vite chunk size warning remain.
- Chrome used the production build and FastAPI with synthetic records.
  Checked guest reading, library install, draft, queue and cancel,
  acceptance of a prepared result, publication and anonymous access.
  Checked widths from 320 to 1366 px, both themes, keyboard actions
  and 13 axe scans. Local checks used no live model or web search.
- Next, test a complete worker run with a reviewer in staging. Collect
  feedback from a first-time user. The API and frontend ship together.

## Demo data on home-server

- Deployed PR #75 at migration 0014. Backed up PostgreSQL, MongoDB and
  files before adding six demo users and seven workspaces. The demo
  users have no global admin rights. Credentials stay outside Git.
- The demo includes 21 tasks, 12 works, 18 files, six publications and
  eight community packages. Nine accepted examples use hand-written
  documents and 24 exact quotes. Their step summaries are examples.
- Three real search_plan tasks reached review on local Qwen 3B. One
  went through a revision. The code task failed at the usage step with
  Ollama HTTP 400. All seven drafts use search_plan and Qwen 3B.
- Checked the owner and guest views in Chrome. Verified all six logins,
  access restrictions, 14 downloads and 21 call logs through the API.
- Next, use a search_plan draft for the live demo. Check the Ollama
  error before demonstrating code generation.

## Workspace release · PR #75

- Collected the local backend, frontend, pipelines, migrations and course
  materials on a branch based on the merged PR #74. The earlier "local"
  sections below describe the state when those features were built.
- Local checks passed on disposable databases (201 application tests,
  8 quality tests and 62 frontend tests). API types match. The first
  CI run found an import order issue. Fixed it and ran Ruff without cache.
- The home-server baseline was PR #73 and migration 0009. Backed up
  PostgreSQL, MongoDB, the data directory and settings before rollout.
  Keep the old image for rollback. Use the checks in [DEPLOY.md](DEPLOY.md)
  to verify the running release. A checkout alone cannot confirm it.
- The [second presentation](docs/defense/round-2/AutoLab.pdf) and
  [speaker notes](docs/defense/round-2/Notes.md) work offline.

## Second course presentation

- Added an [offline gallery](docs/defense/round-2/index.html) with six
  editable Excalidraw diagrams, eight ER views from the earlier study
  materials and nine screenshots. The separate 35-slide presentation
  has speaker notes. The first defense files are unchanged.
- Slides 25–28 explain index choices. Slides 34–35 list all 16 explicit
  indexes. On disposable PostgreSQL 17.11, migration 0014 had 71 B-tree
  indexes excluding Alembic (34 primary keys, 21 unique constraints
  and 16 explicit indexes). Checked sample plans for email, membership,
  workspace tasks, reviewer lookup and queue selection. These are local
  examples with synthetic rows, not server performance measurements.
- Screens show the local React build and FastAPI with synthetic records
  on a disposable PostgreSQL database at 0014. No live model or web
  calls, deployment or changes to application data.
- The database demo passed schema and seed comparison and six tests.
  The access map passed. Checked all six scenes with the Excalidraw
  library and all 23 gallery images in Chrome. Next, rehearse the
  short talk and use the full-size diagrams for questions.

## C4 container documentation

- Added the [C4 level 2 diagram](docs/C4_CONTAINERS.md) for the current
  local source: browser app, API, worker, PostgreSQL, shared files,
  model logs, search and external model/MCP services.
- Checked process and storage boundaries against source and Compose.
  This is documentation only; no deployment or live integration check.
  The diagram flags the older cloud-provider label in the architecture
  overview. Next: use this view in the architecture walkthrough.

## Pipeline Format 2 · local, no deployment

[Format 2](docs/PIPELINE_REVIEW.md) is supported by the engine, task API
and worker. Five built-ins have 2.0.0 releases, including test_plan in python_cli.
Data migrations 0013 and 0014 seed refactor and search_plan. The seven
current releases have 69 steps. Run migrations before worker sync. The two private [starter flows](starter/flows/README.md)
are 2.1.0 drafts. The API checks selected resources by name and kind.
MCP context is lazy and survives restarts on shared task storage.
Legacy YAML still uses global text. No schema change for step bindings.
Check the [access map](quality/pipeline_access.yaml) with
`uv run --offline python quality/check_access.py`. The [matrix](docs/COMPATIBILITY.md) covers
117 combinations with local fixtures. All 32 allowed pairs ran, 85
incompatible pairs were rejected and all nine combined sets passed.
The database demo matches PostgreSQL DDL, seed data, DBML and ER diagrams.
Use search_plan for manual query review. The refactor skill also works
during planning and writing in code and python_cli. The task form has no per-step preview yet.

Verification on disposable databases passed 209 tests including quality
checks. The [database run](docs/database/run.txt) includes six targeted
tests. Both starter flows and local MCP contract checks passed. Model
and web calls used fixtures. No production changes or publications.

## Community packages · local changes, no deployment

- Migration 0012 groups existing releases by author, kind and original
  name. A package keeps its ID, public title, description and stars when
  the author publishes a new revision. One star per user and package.
  Authors may star their own work. An empty package is hidden. Republishing
  with the same identity restores its stars. Downgrading to 0011 keeps
  release content but loses stars and custom display metadata.
- Library → Community supports author search, clickable usernames, Starred,
  Most stars and editing package details. A revision remains private until
  its author explicitly publishes it. The catalog shows the highest version.
- Verified on PostgreSQL 17.11, with 34 tables, 203 columns and 43 foreign
  keys. The database demo checks an upgrade from populated 0011, rollback
  and a two-version star example. 176 Python tests and 62 UI tests passed.
  Chrome used a temporary API and database at 320 and 1100 CSS pixels.
- Before a future rollout, back up PostgreSQL and update API and frontend
  together. Production is unchanged. See [the package guide](docs/EXTENSIONS.md).

## Workspace platform · earlier local changes, no deployment

- [PROJECT.md](PROJECT.md) describes the product direction. Read the
  [extensions guide](docs/EXTENSIONS.md) for the UI, worker pool, provider
  credentials, MCP contracts and limits. The home-server deployment
  predates this code. Do not mix the old and new workers.
- Migrations 0010 and 0011 add workspace resources, task attachments,
  private revisions and separate community releases. The PostgreSQL 17
  demo now checks 32 tables, 196 columns and 40 foreign keys. It tests a
  cross-workspace rejection, rollback, migration parity and parallel claims.
- The Library separates Personal, Workspace and Community. Publishing
  is an explicit action. Withdrawal leaves installed copies and the
  original intact. Chrome exercised this flow on a disposable DB with
  the built UI and FastAPI. It fit 320 and 1100 CSS pixels.
- Workers use SKIP LOCKED and advisory locks. Two processes can pull
  different tasks. Tests exercised two concurrent worker instances with
  blocked fake calls and the startup of a third. Lost-session fencing
  and global provider limits remain open.
- Ollama, compatible chat and Anthropic adapters. The latter two have
  mock HTTP tests only. An in-process FastMCP server exercised the search
  contract. No external model, remote MCP or production acceptance run.
- 174 Python tests and 61 frontend tests passed locally. Typecheck and
  build passed. Existing Fast Refresh and bundle size warnings remain.
- Next: rehearse the updated database demo. Review private pipeline
  execution before allowing untrusted YAML outside the admin import flow.
  Hosting, arbitrary tool actions and autonomous agent steps are future work.

## Earlier database course preparation · before 0010

- First priority is the [course demo](docs/database/README.md). Run
  `./scripts/db-demo.sh` with Docker and cached dependencies. No server
  or model is required. See the [sample output](docs/database/run.txt).
- Fixed the missing 0009 seed in the standalone snapshot. On PostgreSQL
  17.11, normalized schema dumps and five seed catalogs match Alembic.
  Checked 173 column names in ER and DBML and 35 DBML foreign keys with
  delete actions. No production migration or delete rule change.
- The demo checks constraints, triggers, savepoints, the report view and
  queue plans. Strengthened the two-session test to check rollback and
  queue exhaustion. All four migration and concurrency tests passed.
- Rehearse the five-minute walkthrough before the defense. Check the
  course rubric when available. Image and UI work can follow the demo.

## Architecture, image review and UI changes

- See [runtime diagrams](docs/RUNTIME.md), [image audit](docs/IMAGES.md)
  and [proposals by area](docs/IMPROVEMENTS.md). Corrected older notes
  about Alembic, Mongo logs, failed tasks, pipeline uploads and Ollama.
- Use master@home-server via Tailscale (formerly test1a on the LAN).
  Read-only checks found a working HTTP root, PostgreSQL 16.15 and a
  shared API/worker image. All four server images had critical Trivy
  matches. No deployment, server changes or live inference test.
- Local UI changes include guest feed access, password visibility,
  responsive navigation, workspace search, retry actions, task progress
  and evidence links. No database or API changes.
- Passed 145 backend tests with disposable PostgreSQL 17 and MongoDB 8.2,
  20 engine tests, 59 UI tests, typecheck, build and both Compose config
  checks. Lint has Fast Refresh warnings. Vite warns about bundle size.
  Chrome checks used mock responses at 320 and 1100 pixels.
- Next, rebuild and rescan candidates, rehearse a restore and test the
  full review flow in staging. See the newer worker pool notes above.

## Local demo readiness checked 2026-11-27

- Added `docs/LOCAL_DEMO.md`: preparation and offline startup, mock test
  fallback, presentation steps, stack and code map.
- Started Docker Desktop and local Postgres, MongoDB and SearxNG.
  Postgres and MongoDB became healthy. Updated the local development DB
  from 0008 to 0009; no migration files or schema design changed.
  Synced all 12 built-in YAML versions into the local catalog without
  starting the worker or consuming queued tasks.
- Verified 165 Python tests using the disposable local `autolab_test`
  database, 56 frontend tests, production frontend build and all 12
  pipeline YAML files. Python commands used `uv run --offline`.
- API smoke check on 127.0.0.1:8010 passed: frontend HTML/JS/CSS and
  catalogs returned 200; anonymous `/me` returned 401. Mongo ping passed.
  The temporary API process was stopped after verification.
- No local Ollama installation/service was found. Real inference,
  external search, browser interactions, a full app image build and a
  rehearsal with Wi-Fi disabled remain unchecked.
- Mock LLM/web/DNS implementations already exist in tests. They verify
  research evidence and reject/revise/accept, but are not a persistent
  browser demo mode. That mode remains unimplemented. Next: prepare a
  saved demo workspace and either install a local model for `code`, or
  add a development-only fixture worker; rehearse with Wi-Fi off.
- Documentation contradictions found: `PROJECT.md` still says no Mongo
  and SQL snapshot as schema authority; `ARCHITECTURE.md` repeats old DDL
  authority and no-failed-status text. Current migrations and code use
  Mongo logs, Alembic as authority and a failed task status. Flagged here
  and in the demo guide; the historical sections were not silently changed.

What exists now and what comes next. Update it at the end of every work
session, so the next session (human or agent) does not have to work it
out again.

## In one paragraph

The database schema is designed, reviewed and migrated (9 migrations).
The backend is complete for the MVP: API (auth, workspaces, members,
files, tasks, reviews, works, publications, admin) and the worker that
runs pipelines with a local model. The `research` pipeline has run with a
real model on the test server. The frontend has all MVP screens
(`frontend/`), and the API image serves it. Guides for users:
`docs/USER_GUIDE.md`, `docs/TRY_IT.md`.

## Start here next session (handoff 2026-10-10)

**Eval of `deep_research 1.4.0` (read 2026-10-12)**, `qwen2.5:7b`, medium,
copy in `data/runs/deep-1.4.0-7b/` (git-ignored). Problems and next
steps are in `drafts/deep_research.md`. Short: 4 of 6 topics done
(`local_llm`, `attention`: "search found nothing"; SearxNG?);
cited share of kept facts 63-86% (1.3.0: 20-30%); `check_text` removed
only 2-4 sentences per topic (not too strict on 7B); stock phrases
("This report delves into...", "This section explains...") are still
there. The totals are not comparable with 1.3.0 because the search was
thin (`quantization`: 30 facts, 7 sources). **First: rerun the two failed topics
(SearxNG answered a test query on 2026-10-12, but its log shows
engine timeouts, so the failures may be short blocks).** The `autolab-eval` container can be
removed.

**New pipeline `rofl_article` 1.0.0** (2026-10-12, PR #73, deployed the same day): a short funny article from any
prompt. Steps: understand (topic, tone, comic idea, needs_search,
queries) → search/fetch/details only when needed → outline → intro, one
`compose` per section, ending → assemble → abstract. Decisions of the
author: no fact check or end validation for now (too hard, later); the
joke keeps a grain of truth, real details come from the search (quotes
checked by code), a quote in the text is only an imitation; tone comes
from the prompt text (a tone field in the task is later). `assemble` got
optional `parts` and `facts` for it. Migration 0009 (data only). Not
done: a first real run on a model; a model for it (`deepseek-v2:16b`
was pulled on the server on 2026-10-12, not yet added in
Admin → Models; a model per pipeline is in `BACKLOG.md`).

**What 1.4.0 is** (PRs #67-#71, deployed 2026-10-10): 1.3.0 plus
- no stock phrases; `compose` asks again when a short text talks about
  the task ("Here is an introduction...");
- `dedup`: repeated facts removed per section (code: exact repeats;
  model: pairs that say the same);
- `cover` (the author's idea): a coverage table per part (planned / used
  / unused facts, from the [n] marks); while facts are unused, one more
  paragraph with up to 4 of them, at most 3 calls per part; facts no
  part took go to the last part of their section;
- `check_text` (idea D): every sentence checked against its quotes;
  "new" and "wrong" sentences are removed (listed in the step output).
A 3B test run (MVCC topic, 17 min, 15 cited facts) went through all steps.

**Token use** (author, 2026-10-10): 40% of the weekly limit in two days.
Agreed: short sessions with a handoff; do not keep a session open while
an eval runs; read outputs selectively (grep, numbers); short replies;
routine work (deploy, CI) can run on a cheaper model.

**Goal now: quality, not speed** (author, 2026-10-09): "a well written
text with checked facts, and enough material; for a ~3 hour run a solid
piece of work, not a collection of quotes". Speed work is paused.

**Baseline read (2026-10-09).** `deep_research 1.2.0` on `qwen2.5:7b`,
5 of 6 topics done (43-63 min each; `attention` failed: the search
engines blocked us, 6 candidate pages from 18 queries). A copy is on the
laptop: `data/runs/deep-1.2.0-7b-baseline/` (git-ignored). What made the
text weak: each section is a list of "fact [n]." sentences with no idea
that connects them; facts in the wrong section; repeats; filler
sentences without a source; only 1/4-1/3 of the kept facts are used; no
introduction or conclusion; "[19, 20]" marks were not seen as marks.

**Quality work: the author chose A, B, C, E, F** (D, a check of each
sentence against its quote, is postponed):
- F (PR #63, merged): `search` config `min_candidates`: too few pages ->
  the empty queries get one more round after 2 minutes.
- A + B + C + E: `deep_research 1.3.0` (PR in progress, see below):
  sections with real headings; `group` sorts facts into sections (0 only
  for off-topic facts); `subplan` splits a section into 1-3 parts with a
  main point, each fact in one part, at most one part per 3 facts;
  `write_parts` writes 1-3 paragraphs per part (by its number of facts);
  `compose` writes the introduction, the opening of each section and
  the conclusion; `assemble` renumbers facts 1, 2, 3. Fixes on the way:
  a mark after the full stop ("blue. [1]") belongs to the sentence
  before (this wrongly gave "no source" notes in `research` too); a
  paragraph with JSON in it is dropped.
- Not marked "no source": the introduction, the section openings and
  the conclusion (they should hold no facts). The author may change this.
- 3B test runs vary a lot (15 vs 1 cited facts), so 3B runs are only
  a smoke test.

**Eval of 1.3.0 (2026-10-10)**, `qwen2.5:7b` medium, 8k context, on the
server (copy: `data/runs/deep-1.3.0-7b/`, git-ignored):

| Topic | Min | Words | Parts | Cited | Sources | No source |
|---|---|---|---|---|---|---|
| rag | 68 (+25) | 1587 (+774) | 14 | 36 (+4) | 22 | 18 (+14) |
| quantization | 94 (+31) | 1249 (+874) | 13 | 28 (+15) | 20 | 19 (+17) |
| local_llm | 85 (+28) | 1222 (+615) | 11 | 28 (-1) | 15 | 8 (+6) |
| attention | 87 (1.2.0 failed) | 1001 | 11 | 26 | 18 | 11 |
| postgres_mvcc | 81 (+27) | 1951 (+1191) | 14 | 46 (+17) | 25 | 22 (+17) |
| rust_cpp | 72 (+28) | 927 (+509) | 8 | 26 (+7) | 17 | 7 (+4) |

All 6 topics done (the search round of PR #63 saved `attention`). The
text is 2-3 times longer and reads as connected paragraphs with an
introduction and a conclusion. Problems that are left:
1. "No source" sentences (the "why it matters" part) sometimes carry
   wrong claims, e.g. "an active transaction holds a lock on the row,
   so VACUUM cannot remove it" (the real reason is the xmin horizon).
   This is idea D (check each sentence against its quote).
2. The same fact from several pages: marks pile up ("[1][2][3][4]").
   Facts need a dedup step before grouping.
3. Only 20-30% of the kept facts are cited (130 kept, 36 cited in rag).
4. Overlapping sections (a part "Tuning Autovacuum" in one section and
   a section "Tuning Autovacuum"), a part heading equal to its section
   heading, a thin last section.
5. Stock phrases: "This section delves into..." (9 times in 6 works).
6. The model talks about the task in the introduction: "Вот введение
   длиной от 3 до 5 предложений..." (2 of 6 works).
The author chose 5, 6, 2, 1 and the coverage idea for 3 (all in 1.4.0,
see the top of this section). Item 4 (overlapping sections) is open.

**Direction from the author (2026-10-09), after the quality work:**
- First a complete working system: comfortable UX and UI, a strong
  ("competitive") worker. Then split the architecture into separate
  modules with stable APIs and their own docs. Open question: what does
  "competitive" mean (report quality vs. Perplexity/GPT Researcher,
  parallel tasks, or reliability)?
- Test coverage: done (PR #65): CI runs `pytest --cov` and writes the
  table to the run summary; no minimum yet. 84% on 2026-10-10. Files
  below 70% then:

  | File | Cover |
  |---|---|
  | `backend/autolab/cli.py` | 0% |
  | `backend/autolab/api/openapi.py` | 0% |
  | `services/publications.py` | 43% |
  | `services/catalog.py` | 53% |
  | `autolab_engine/cli.py` | 54% |
  | `services/members.py` | 59% |
  | `services/auth.py` | 62% |
  | `worker/main.py` | 62% |
  | `services/pipelines.py` | 64% |
  | `api/app.py` | 64% |
  | `services/tasks.py` | 68% |

  Proposal: tests for permissions and services first (auth, members,
  publications), then a minimum (e.g. `--cov-fail-under=85`).
- Maybe a separate docs site (proposal: Starlight or MkDocs from the
  existing `docs/`, built in CI, GitHub Pages). Not decided.
- The author will send UX/UI notes for AutoLab and the panel.

**State of the code (all merged and deployed, PRs #54-#61):**
- The pipeline engine is its own package, `packages/engine`
  (`autolab_engine`, uv workspace; plan: `drafts/engine.md`, steps 1-3
  and 5 done; step 4, moving the step reference docs, is left). It has
  no database; the worker is a thin layer (`TaskLlm` implements
  `LlmClient`, the runner calls `run_step`, `assemble_work` saves what
  `build_work` makes).
- CLI: `uv run autolab-engine check | run | eval | compare` (engine
  README). Local runs can use the server's Ollama
  (`--ollama-url http://192.168.0.101:11434`) and the local SearxNG
  (`docker compose up -d searxng`, port 8888); the server's SearxNG is
  not reachable from the LAN.
- Stricter language check (PR #57): no letter of a third alphabet
  (Chinese inside Russian text), up to 2 retries.
- Not checked after the deploy: one short `research` task from the web
  app (the agent cannot create tasks: writes to the server database are
  blocked for it).

**Other open items:**
- serverload (host panel) is its own private repo,
  `Jason1258t/serverload`, installed on the server (port 8002). The
  author will send UI/UX notes for AutoLab and the panel later.
- Backlog from this session: search in several languages (task
  language, English, model's choice), search engine blocks
  (`BACKLOG.md`).
- Moving Ollama into a container: not needed now (systemd limits are
  applied); see the answer of 2026-10-08 if it comes up again.

Unfinished, in the order the author cares about:

1. **Token budgets per step** (`drafts/token_budgets.md`, PR #37). The
   author's point: "small steps" is a property of the model, not of the
   product, and a "small step" must be recalculated per model (today a
   step is barely a couple of sentences). **Accepted** on 2026-10-08:
   columns on `models`; thinking left at the model's default; six size
   classes (`small`, `medium`, `large` and `small_think`,
   `medium_think`, `large_think`); phase 1 first. Done in phase 1:
   retry a cut answer with 2× the limit and window guard (PR #42);
   budget report view `llm_step_budgets` (PR #43); per-call timeout
   from the learned model speed (PR #44; `LLM_TIMEOUT_SECONDS` is now
   the first-call timeout and the upper bound, 3600 on the server).
   Short `verify` answers: `research 1.2.0`, `deep_research 1.1.0`
   (PR #45). Phase 1 is done. Phase 2 is done (PR #46, migration 0008):
   `models.size_class` / `reasoning_tokens` / `max_output_tokens`, the
   output limit adds thinking room for `*_think` classes, an edit dialog
   for models in the admin page. Phase 3: config values by size class
   and `fetch.max_chars: auto` (PR #48); batches in `verify` / `group`
   with `research 1.3.0` and `deep_research 1.2.0` (PR #49). Phases 1-3
   are done. Measured on 2026-10-08 (`drafts/token_budgets.md`,
   "Measurements"): fact extraction is 2/3 of a 7B deep research. Still
   to measure: 1.2.0 on `qwen2.5:7b` (task 6 failed on search). Then
   phase 4 (suggest values from the report).
2. ~~A heavy model~~: `mistral-small:22b` (12 GB) is in the catalog:
   ~2 tok/s writing, ~27 tok/s prompt reading, valid JSON and exact
   quotes in the benchmark. `llama3:8b` and `phi3:mini` were removed to
   make room (the author's choice); 9 GB of disk are left. 32B models do
   not fit in 14 GB of RAM.
3. **Limit Ollama's resources** so a big model cannot take the server
   down: commands are ready in `DEPLOY.md` ("Keep the server alive").
   They need sudo, so the author runs them; then check with a 14B task.
4. **New pipelines and features** (asked 2026-10-08), each needs a
   short design first:
   - **A "giga" pipeline** that may run up to ~8 hours (e.g. on
     `mistral-small:22b` or a 14B model): more sub-questions, more
     rounds, a longer report. Come up with an example task for it (e.g.
     "a review of open-source self-hosted LLM tools in 2026: features,
     licenses, hardware needs, with sources").
   - **Code review pipeline** with attached files: first check that file
     upload works end to end, then a pipeline that reads up to ~10
     attached files (workspace files for now) and reviews them.
   - **Reports in review mode**: what the code is (structure, purpose,
     main parts) and what could be improved, as a readable report.
   - **Several output files per task.** The original spec said a task may
     produce any number of files; today a work is one Markdown text (code
     works put files as code blocks into it). Design: a work with
     several files (download one or all), shown in the web app.
5. **Chat language**: the author may write Russian or English at any
   time; reply in the language of the message (repository texts stay
   English).

Server disk (2026-10-08): `/` was only 100 GB (the Ubuntu installer
keeps the rest of the LVM volume group free). The author grew it to
300 GB with `lvextend -r`; about 628 GB are still free in the volume
group (`sudo lvextend -r -L +200G /dev/ubuntu-vg/ubuntu-lv` to add more,
online). Ubuntu is on a 1 TB HDD (`sda`); Windows is on the NVMe disk
(`nvme0n1`), never touch it. Models load slowly from the HDD (a 12 GB
model takes 1-2 minutes the first time).

Models on the server (2026-10-08; benchmark = the summarize step with a
6000-character page, 8k context): qwen2.5:3b and qwen2.5-coder:3b ~49
tok/s, gemma2:2b ~48, gemma3:4b ~16, qwen2.5:7b and qwen2.5-coder:7b ~9,
llama3.1:8b ~7.5, qwen2.5:14b and qwen2.5-coder:14b ~3.2, mistral-small:22b ~2
(all available);
deepseek-r1:7b off (thinking uses up the small step limits). All gave
valid JSON with exact quotes.

## Next

1. ~~Deploy~~: done 2026-10-07 (`main` at PR #30; migration 0004 ran;
   `COOKIE_SECURE=false` added to the server `.env`, old file kept as
   `.env.bak-<date>`). The app: `http://192.168.0.101:8000`.
2. The author goes through `docs/TRY_IT.md` and writes feedback; then
   fixes and improvements from it, one small PR each.
3. The author's list (2026-10-08):
   - ~~Result in the language of the task~~ (`worker/language.py`).
   - ~~Upload pipelines from the admin page~~ with validation and a
     "Check" button: saved as `data/pipelines/<name>/<version>.yaml`,
     registered at once (`services/pipelines.py`, migration 0006 for the
     `pipeline_uploaded` activity). The form fills in the next version;
     the newest is shown as a hint.
   - ~~Pipeline management~~ in the admin page: list, versions (built-in
     or uploaded, tasks per version), YAML of each version.
   - ~~Docs~~: `docs/PIPELINES.md` (full guide) and `docs/STEP_KINDS.md`
     (new step kinds with backward compatibility).
   - Later: a library of scenarios and steps published by authors
     (`BACKLOG.md`).
   - Deployed 2026-10-08 (migration 0006 ran on the server).
4. Later (`BACKLOG.md`): the other three pipelines, live push instead of
   polling, HTTPS / access from outside, user search.

## The React frontend (how it was built)

Decided 2026-10-07: Vite + React 19 + TypeScript (5.9; `openapi-typescript`
does not support 6 yet), React Router, TanStack Query, Tailwind +
shadcn/ui, API types generated from FastAPI, Vitest + Testing Library +
MSW. Structure: Feature-Sliced Design, light version (`frontend/README.md`).
English only, but every text goes through i18next. Warm, Claude-like light
and dark themes (accent colors checked for 4.5:1 contrast).

Screens, one PR each:
1. ~~Base + log in / sign up~~ (PR #16): API client (access token in memory,
   refresh cookie, one refresh for parallel 401s), session, themes,
   translations, first workspace list, CI job `frontend`.
2. Workspaces, in three PRs:
   - ~~2a: list + workspace page~~: tabs (mine / public / free, the tab is
     in the URL), create and edit (dialog), archive / unarchive / make
     public / take / leave / delete (each asks first). `workspaceRights()`
     in `entities/workspace` hides buttons the user cannot use.
   - ~~2b: members~~: list, add by username or email, editor / reviewer
     checkboxes (owner: both; editor: reviewer only), remove (asks first).
     Hidden for visitors of a public workspace. The owner is the first
     row (`WorkspaceOut.owner_username` / `owner_display_name`, decided
     2026-10-07).
   - ~~2c: tabs on the workspace page~~ (`?tab=` in the URL): tasks
     (list with status), files (upload several, download through the API
     client, remove), members, activity (owner, editors, admins; unknown
     actions show their raw name).
3. Task screen, in two PRs:
   - ~~3a: new task + task page~~: "New task" dialog (pipeline, model,
     reviewer) creates a draft; task page `/tasks/:id` with the input,
     all steps (from `plan` before the worker starts, then from `steps`;
     revisions after a rejected review get a heading), queue / edit draft
     / cancel / delete, polling every 3 s while queued or running.
     Backend: `GET /tasks/{id}` has `plan` and each step has `step_id` /
     `kind` (read from the pipeline file, cached by hash).
   - ~~3b: model calls~~: under each step, its calls (status, attempt,
     tokens, time, error); click a call to load its full prompt, expected
     JSON shape and answer (`GET /calls/{id}/log`, now typed as
     `CallLogOut`). Shown only as plain text (web pages are untrusted).
4. ~~Review~~: on the task page. The assigned reviewer, the owner,
   editors and reviewers accept, or reject with a comment (the button
   stays off without one); a rejection puts the task back in the queue.
   Review history with names. Owner and editors change the reviewer
   (select in the header) until the task is done or cancelled.
5. ~~Work view~~ (done before 4, the reviewer needs it): Markdown text
   (`react-markdown`: no raw HTML, no unsafe links), *(⚠ no source)*
   marks highlighted and counted, sources with their quotes. On the task
   page ("Result"), on `/works/:id`, and as a Works tab / list.
   `/workspaces/:id` and `/works/:id` also work without login (public
   workspaces, accepted works only).
6. ~~Publish + public feed~~: **Publish** on a done task (workspace
   owner only): pick one of my publishers or create one in the same
   dialog, title, description. Public pages without login: `/feed`,
   `/publications/:id` (text, sources, quotes; no reviewer warning),
   `/publishers/:id`. "Feed" link in the header.
7. ~~Admin~~ (`/admin`, "Admin" in the header for admins): models (add,
   switch "available"), providers (add), global activity log, give or
   take admin rights by user id (member rows now show the id), and
   "Remove from the feed" on a publication.

All API routes: `drafts/backend_spec.md` section 7, or
`http://localhost:8000/docs` when the API runs.

**Postponed: access to the server from outside the home network.**
Options (2026-10-07): (a) Tailscale: private network for own devices,
HTTPS through `tailscale serve`, nothing opened to the internet
(recommended); (b) Cloudflare Tunnel: public HTTPS address, needs a
domain and more protection (login rate limits, sign-up rules); (c) router
port + reverse proxy: not recommended. Also to tighten on the server:
Ollama listens on all interfaces without a password, open-webui on
0.0.0.0:3000, SSH still accepts passwords. Until HTTPS exists, the server
can run with `COOKIE_SECURE=false` (only on the home network).

## What exists

**Guides** (for using the app): `docs/USER_GUIDE.md`, `docs/TRY_IT.md`
(guided tour with expected results and a feedback template).

**Design docs** (reasons for every decision):
`drafts/schema_design.md` (schema), `drafts/backend_spec.md` (backend,
permissions, API), `drafts/pipeline_spec.md` (pipeline files and step
kinds), plus `drafts/workspaces.md`, `drafts/llm_manager.md`,
`drafts/results_and_evidence.md`, `drafts/audit.md`, `drafts/auth.md`.
After-MVP ideas: `BACKLOG.md`.

**Schema** (source of truth: `migrations/versions/`):
- 0001: 27 tables, 8 ENUM types, 2 triggers, seed data.
- 0002: role `viewer` renamed to `member` (Discord-like base role);
  activity actions `unarchived`, `workspace_deleted`.
- 0003: task status `failed`; table `workspace_files`; activity actions
  `file_added`, `file_removed`.
- 0004: `sessions.previous_token_hash`, `rotated_at`: the previous refresh
  token works for 10 s after a refresh (a reload during a refresh no
  longer logs the user out).
- 0005 (data only): pipeline rows `deep_research`, `code`, `python_cli`.
- 0006: activity action `pipeline_uploaded`, target type `pipeline`.
- 0007: view `llm_step_budgets` (token use per model and pipeline step:
  limit, average/max output, cut and invalid share, seconds, speed).
- 0009 (data only): pipeline row `rofl_article`.
- 0008: ENUM `model_size_class` (6 values); `models.size_class`,
  `reasoning_tokens`, `max_output_tokens`; classes set for the server's
  models by name; `deepseek-r1:7b` available again (`medium_think`).
- Snapshots kept in sync (checked with a `pg_dump` diff):
  `workbench_schema.sql`, `workbench_schema.dbml`, `er_diagram.md`.
- **Outdated:** `drafts/schema_design.html` (the published schema page)
  does not show migrations 0002-0004 yet. Update it on request.

**Backend** (`backend/autolab/`, Python 3.13, uv; build order in
`drafts/backend_spec.md` section 13, PRs #1-#14 and #15):
- `api/`: FastAPI routers; `services/`: rules, one transaction per action;
  all access rules in `services/permissions.py`.
- `worker/`: `autolab-worker`: pipeline sync, `SKIP LOCKED` claim, LLM
  manager (one queue per model), Ollama adapter, research step kinds,
  revise after a rejected review, work assembly, log cleanup.
- `cli.py`: `autolab create-admin`, `autolab add-file`.
- 89 tests (`tests/`), against a real Postgres and MongoDB in Docker;
  CI on every PR (`test` job required for `main`, plus an `image` job).

**Pipelines:** only `research`: 1.0.0, and 1.1.0 (2026-10-07: up to 20
candidates, at most 2 per site, read until 8 pages have real text, at
least 3 or the step fails; 4 queries)
(plan → search → fetch → summarize → verify → synthesize → write), and
`deep_research` 1.0.0 (3 rounds that fill the gaps, up to ~65 pages,
one section per sub-question, 25-40 min; new step kinds in
`worker/kinds/deep.py`; migration 0005 adds the pipeline rows
`deep_research`, `code`, `python_cli`), `code` 1.0.0 (1-2 files, one
check-and-fix round) and `python_cli` 1.0.0 (requirements, design, 2-4
files, two check-and-fix rounds, review, usage); code kinds in
`worker/kinds/code.py`, static checks only (`ruff` is now a runtime
dependency), a sandbox is in `BACKLOG.md`. The
other three pipelines (`opinion_survey`, `study_notes`,
`creative_writing`) have no file yet.

**Web app on the server:** the Docker image builds the frontend (Node
stage) and the API serves it (`api/frontend.py`), so the whole app is at
`http://192.168.0.101:8000`. The server's `.env` needs
`COOKIE_SECURE=false` while there is no HTTPS.

**Infrastructure:**
- Local: `compose.yaml` (Postgres 17 on 5433, MongoDB 8.2, SearxNG on
  8888). How to run: `DEVELOPMENT.md`.
- Test server: `DEPLOY.md`. `http://192.168.0.101:8000` (local network,
  no HTTPS). `~/autolab` on `master@192.168.0.101`, `compose.server.yaml`
  (api, worker, MongoDB 8.2, SearxNG) + the server's own Postgres 16
  container (database `autolab`, role `autolab_app`) + Ollama on the
  host (0.34). Model in the catalog: `qwen2.5:3b` (fits the 4 GB GPU).
  User 1 (`testuser`) is an admin.

## Results of the real runs (server, `qwen2.5:3b`)

- `research`, task 1: ~105 s, 18 calls, all valid JSON, ~3.5 s per call.
  Code dropped 2 invented quotes; `verify` dropped 4 "partly" facts.
  Work: 3 sources, 4 quotes.
- Revise after a rejection: ~30 s, 3 calls; only `synthesize` and `write`
  ran again, with the reviewer's comment.
- **Main weakness:** `write` adds sentences without a source, even when
  asked not to. Since 2026-10-07 such sentences are marked
  *(⚠ no source)* and counted in the step summary (decision: mark, do not
  drop; dropping is in `BACKLOG.md`).

## Open questions

- **Fact extraction on slow models** (2026-10-08 benchmark): the model
  always fills the maximum of 3 facts per page, and `verify` drops more
  than half of them; on a 7B model this step is 60 of 88 minutes.
  Options: fewer facts per page on bigger classes; or ask only for facts
  whose quote fully supports the claim (fewer, better facts, cheaper
  `verify`); or both. Waiting for the author.

- University course requirements (exact DBMS version, required topics
  like normalization and transactions): assumed PostgreSQL + 3NF so far,
  not confirmed against the actual course.
- Should `DEVELOPMENT.md` also cover the SSH tunnel for DataGrip to the
  server's Postgres (port 5432 is localhost-only there)?
- Search languages and search engines: moved to `BACKLOG.md` ("Worker
  and pipelines"). Decided: the language of search queries does not
  matter (a Chinese query from `qwen2.5:7b` is fine); only the finished
  work must be in the task's language.

## Working agreements (for agents)

- Read `AGENTS.md` first. Plain English in code, docs and commits.
- GitHub flow: a `feature/*` branch and a PR per step. Required CI checks
  on `main`: `test` (backend), `frontend` (lint, types, tests, build, API
  types up to date), `image` (Docker build). Auto-merge is allowed for the
  agent's PRs (merge commit). Docs the author wants to read first: open
  the PR, do not merge.
- Running locally: `docker compose up -d`, then the `api` and `web`
  configurations in `.claude/launch.json` (or the commands in
  `DEVELOPMENT.md`). Local test account: see `DEVELOPMENT.md`.
- Document schema changes and product decisions in the same change.
  Update migrations, diagrams and tests where needed.
- Never type passwords. Server access is by SSH key (the key is in the
  macOS agent); the agent's command sandbox blocks the local network, so
  SSH commands need the sandbox turned off.
- Keep `CURRENT_STATE.md`, `drafts/backend_spec.md` (build order) and the
  schema snapshots up to date in the same PR as the change.
