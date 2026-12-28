# Task delivery and personal gateways

The [runtime](RUNTIME.md) and [container diagram](C4_CONTAINERS.md)
describe the local source. Use migration 0020 and the [task contract](TASK_LIFECYCLE.md). See the [workspace cloud](EXTENSIONS.md#workspace-cloud)
for tool permissions and MCP token bindings.

## Decision and scope

JetStream keeps durable delivery and operational events. A private backend
process, `autolab-control`, selects a worker for each job. Moving admission
out of the broker lets us use a fresh memory sample and share a provider
limit across models. PostgreSQL still owns tasks and evidence. API and Control share the
database, data files and log store. The optional [cloud host](CLOUD.md)
needs read access to deployment rows and selected resource and workspace columns.
Only control reads personal credentials from OpenBao.

Workers are trusted computers that can read assigned task data, fetch
source pages and produce results. Give each a dedicated registration
token. They open an outbound WebSocket and need no SQL, MongoDB, NATS,
OpenBao, JWT, MCP or hosted model credentials. They do not load the
backend `.env`. Do not export it into a worker shell.

```mermaid
sequenceDiagram
    participant A as FastAPI
    participant J as JetStream
    participant C as Control
    participant D as Backend storage
    participant W as Worker
    W->>C: Register ID, pool, token, model list and resources
    W->>C: Periodic telemetry
    A->>D: Validate workspace, provider and model
    A->>D: Commit queue or rejected review
    A->>J: Publish task ID and previous start
    C->>J: Pull when a worker is free
    C->>D: Verify run and route, claim after reserving capacity
    C->>J: Running event with worker ID
    loop Each remaining step
        C->>W: Pinned pipeline, inputs and resolved instructions
        W->>C: Request search or model call for this step
        C->>C: Check quota, task, binding and grant
        alt Explicit worker endpoint
            C->>W: Generate via registered provider ID
            W-->>C: Adapter result
        else Backend gateway
            C->>C: Resolve credentials if needed and call selected provider
        end
        C->>D: Log model attempt and answer
        C-->>W: Return the answer
        W-->>C: Return structured step output
        C->>D: Check run and save progress
    end
    C->>D: Assemble work and evidence, commit status
    C->>J: Publish status and acknowledge
```

## Configure and inspect a pool

Use a separate directory outside the checkout and data mount. For the
first local worker, create a file once. Keep the directory readable only
by the control account and the selected file readable by its worker.
The server image runs as UID 1000. Use a fresh directory or an existing
token. Do not overwrite an active token.

```sh
export WORKER_TOKENS_DIR="$HOME/.config/autolab/workers"
(umask 077 && mkdir -p "$WORKER_TOKENS_DIR/default" && set -C &&
 openssl rand -hex 32 > "$WORKER_TOKENS_DIR/default/local")
```

Set `WORKER_TOKENS_DIR` to this **absolute** path in the backend `.env`
for future starts. The server Compose file mounts the directory on
control and just the selected file on the worker. Defaults are
`/etc/autolab/workers`, pool `default`, worker `local`. Use the same
image for all processes. Do not scale one ID to several replicas.

For development start dependencies, apply migrations and start FastAPI
as in [development](../DEVELOPMENT.md). Run each command below in a
separate terminal. Use a clean environment for the worker.

```sh
uv run autolab-control
WORKER_ID=local WORKER_TOKEN_FILE="$HOME/.config/autolab/workers/default/local" uv run autolab-worker
uv run autolab workers
uv run autolab queues --watch
```

For another process create a new token at `<root>/<pool>/<worker_id>`
and set `WORKER_POOL`, `WORKER_ID` and `WORKER_TOKEN_FILE` accordingly.
A token must have at least 32 bytes. IDs are unique across pools.
A disconnected worker retries every three seconds. To revoke access,
remove its file and end its session by restarting control. Recreate
the worker container after replacing a bind-mounted file.

The local URL is `ws://127.0.0.1:8765`. Compose uses `ws://control:8765`
on a private network with no published control port. For another host use
a private TLS proxy and `CONTROL_URL=wss://...` or a secure tunnel. Never
expose raw WebSocket, NATS or storage ports to the Internet.

### Provider selection and placement

In a workspace, choose **New task → Model provider → Model**. The first
list includes global providers and connected account gateways with an
available model. The second list uses only that provider ID. A personal
gateway shows its owner and API root. Changing providers resets the model.
A sole choice is preselected. Check the draft before queueing.

The client groups `GET /api/v1/models?workspace_id=7` by provider ID.
Appending `&provider_id=8` also filters on the server. Task creation now
requires both `provider_id` and `model_id`. Send the two together to
change a draft. The API checks workspace visibility before checking the
pair and returns 422 for a mismatch. PostgreSQL stores the existing model
FK. The provider cannot be changed through the worker protocol.

By default control calls every provider through the catalog API root.
An ordinary worker needs no installed model server, adapter instance or
GPU. Ollama, NVIDIA and Sybil are examples of providers. NVIDIA and Sybil
use the same chat protocol but have independent catalogs, grants and
limits. Personal and keyed endpoints always use the backend gateway.

For an unkeyed model server beside a worker, explicitly enable its provider
ID on control. Configure the matching worker with the same ID and API.
This example runs a compatible chat server on a worker host.

```dotenv
# Control
WORKER_PROVIDER_IDS=[12]
# Worker
WORKER_ENDPOINTS={"12":{"api":"openai_compatible","url":"http://127.0.0.1:8080/v1","models":["local-chat"]}}
```

Other API types include `ollama` and `anthropic`. Use a URL reachable from
the worker, such as `http://host.docker.internal:11434` for a host service
in server Compose. This explicit URL replaces the catalog root for worker
execution. Leave out `models` to accept all models of that provider.
A worker advertises provider IDs, protocols and model names only. A
missing match leaves a task queued. No automatic provider substitution.
These capabilities come from operator configuration, not a health probe.

Deploy API, web, control and workers together. Worker protocol v2 replaces
the earlier model list and single URL settings. Reconfigure any existing
worker-side endpoint before upgrading.

### Worker operations

Open **Admin → Workers** (`/admin?tab=workers`). The page refreshes every
five seconds while visible. Use **Refresh** for a new sample. The web
client only talks to FastAPI. Both routes require the existing admin role.

- **Pause** stops new assignments for the selected pool and worker ID.
  It leaves a running job and its slots in place until the job ends.
  **Resume** allows new assignments. Control saves these choices by
  atomic replacement of `DATA_DIR/worker-pauses.json`. Keep that directory
  writable and persistent across control restarts. A pause applies on
  reconnect. A paused ID remains visible even when offline. Control also
  remembers the last heartbeat of up to 100 disconnected workers in memory.
  Token provisioning and revocation stay with the operator.
- **Task placement** lists queued and running task IDs. Search by ID or
  page through the results. Expand a row to compare workers in its pool.
  A queued task uses the live admission check without taking a slot.
  Control also checks the exact JetStream subject, including the previous
  start. A missing delivery may still be waiting for publication or repair.
  Control keeps up to 1,024 recent retry timers for lock and capacity waits.
  A pending delivery alone gives no start time or promised worker.
- Running tasks show the actual comparison at reservation. The first
  eligible worker wins. The second shows which tie-break mattered. Other
  workers show the first failed check. A running row without a matching
  task ID and start time on control has no known assignment. Check the
  next sample and recovery logs. **Recent assignments** keeps the last
  50 committed choices in memory, including repeats. Control restart
  clears this history. A recorded choice says nothing about the result.
- **Task queues** separates database states, reserved slots and JetStream
  consumer counters. A delayed retry still needs an ACK. A missing
  consumer has unknown counters. Samples cross several systems and can
  briefly differ during a claim, completion or recovery.
- **Gateway load** shows slots, calls started in the past minute, caps and
  any remaining delay, including HTTP 429. Personal gateways use numeric
  IDs only. The response omits task content, account details, endpoint
  URLs, secret references and credentials.

`GET /api/v1/admin/operations` accepts `task_id`, `recent`, `offset` and
`limit` (default 10, maximum 25). Filters apply only to the task list.
`PUT /api/v1/admin/workers/{pool}/{worker_id}` takes `{"paused": true}`
or `{"paused": false}`. An unknown worker returns 404. Both use private
NATS request/reply on `autolab_v1.operations`. Only trusted backend services
should have access to this subject. A timeout or missing coordinator
returns 503. Check the next sample before repeating a change after timeout.
Control logs the admin ID and requested state.

### Scheduling

The default is one task in pool `default`. Configure API and control
together. Use real provider IDs, including the IDs of personal gateways.

```dotenv
POOL_LIMITS={"default":3,"dedicated":1}
PROVIDER_POOLS={"1":"dedicated"}
GATEWAY_LIMITS={"1":{"concurrent":1},"7":{"concurrent":2,"rpm":30}}
```

- A worker runs one task. The worker and pool slot stay reserved during
  the run. Control checks provider saturation at admission, then shares
  a semaphore per provider across pools. Each attempt takes a slot after
  its quota wait. On cancellation a pending Control-side HTTP request
  keeps its provider slot until reply or timeout. The worker becomes free
  independently. A late reply cannot complete the cancelled call.
  Fetch, search and waiting for RPM use no provider slot. The slot includes
  call setup and recording. Supply a registered worker for each pool.
- The worker sends CPU load and free RAM every five seconds. Linux
  cgroup v2 memory limits reduce reported RAM. Workers with endpoints
  can also report VRAM, the largest free amount on one GPU seen by `nvidia-smi`. Missing GPU telemetry cannot
  satisfy a positive VRAM requirement. Make the GPU utility and device
  visible in the container for those models. Set realistic catalog
  requirements for worker-side providers. Backend endpoints ignore
  worker model memory requirements. All tasks require `WORKER_MIN_RAM_MB`
  (default 128 MiB) in addition to any local model RAM. CPU load ranks eligible workers, then free required GPU
  memory, free RAM and oldest assignment. Several processes on one host
  can report the same resources. Use a shared pool cap for that host.
- A session expires after 20 seconds without a valid sample. The
  `workers` command shows the current sample, age, task, provider,
  active calls and rate delay through private NATS request/reply.
  See [worker operations](#worker-operations) for the admin view.
- `concurrent` is a hard provider cap. Optional `rpm` limits attempts
  in a rolling minute, including retries. Control restores recent starts
  from `llm_calls`. Hosted HTTP 429 pauses that provider according to
  `Retry-After` (default 60 seconds, maximum one day). This extra delay
  lives in memory. An active task waiting to retry keeps its worker and pool slot.
  Quotas are per provider ID. Usage outside this installation or via
  another gateway for the same key is unknown.
- Drain jobs and restart API and control together when changing pools.
  Run only one coordinator. PostgreSQL advisory lock -2 guards it and
  -1 serializes pipeline sync. Budget one guard connection per active
  task plus leadership and short transactions. Avoid idle transaction
  timeouts below the longest run. Losing control pauses new assignments.

## Delivery and failure handling

FastAPI provisions a durable consumer per pool and notifies the broker
after commit. On startup, reconnect and every minute it repairs abandoned
runs and republishes missing jobs. Subjects are
`autolab_v1_jobs.<pool>.<task_id>.<run>`, with an empty body. The run is
`new` or the previous UTC start in microseconds. Conditional publication
suppresses duplicate outstanding jobs. The stream rejects writes over
64 MiB. A failed publish leaves the task queued for repair.

Control checks the ID, run, route and queued state under a row lock.
It acknowledges stale jobs. When the task does not fit, control requests
redelivery after 2, 4, 8, 16 and then 30 seconds. A locked task retries after two seconds. JetStream counts delayed jobs as unacked,
so the consumer has no pending cap. Control bounds active work separately.
The `queues` command distinguishes unacked deliveries from pool capacity.
A large incompatible backlog can cause repeated checks.

Control renews delivery every ten seconds. After 30 seconds without a
renewal JetStream can redeliver. The task guard prevents a second claim.
On worker loss, control releases the guard, fails interrupted calls,
resets unfinished steps and republishes the new generation. Completed
outputs survive. Replies must match the current socket and random turn.
Control verifies the task start before accepting step writes. An external
call can still repeat after an interruption. Cancellation cannot recall
sent requests. Each WebSocket frame is limited to 32 MiB.

Control checks DB status and the start timestamp every second, even
without cancel events. An interrupted conversation closes before another
assignment. Heartbeats cannot extend a turn. `WORKER_TURN_TIMEOUT_SECONDS`
defaults to 300. Worker-side generation gets at least its request deadline
plus 15 seconds. `WORKER_MAX_INTERRUPTIONS` defaults to three per review
cycle. Set the same value on API and Control. Capacity deferrals do not
count as interruptions. The final loss ends the task with `interrupted`
or `worker_timeout`. Already submitted external work can still finish.

Assignments carry referenced outputs and the URLs or queries needed to
skip duplicates. Dynamic templates can require the full output map.
Control logs outbound frame sizes at debug level. Check the largest
step and available memory when choosing a worker budget.

Status events on `autolab_v1_events.<status>` carry task ID, status, time
and optional pool, worker and run. Retention is 24 hours or 16 MiB. They
can be missing, duplicated or out of order. Use the task API for current
state. Restore compatible database and file backups together and start
a fresh broker after a restore. The offline SQL claim helper is only for
isolated tests and the course demo.

## Personal gateways

1. Open **Library → Gateways** over HTTPS or localhost. Choose a provider
   and its API format. Give it a name and enter a key. The server never
   returns the stored value. A saved key has not passed a generation test.
2. Load the public catalog for [NVIDIA](https://docs.nvidia.com/nemo-helix/documentation/reference/troubleshooting/guardrails)
   or [Sybil](https://docs.sybil.com/api/models), or enter a chat model ID.
   Check its context size and add it. A catalog can contain models that do
   not support chat. Public discovery sends no key and makes no generation.
3. Connect the gateway to a workspace you own or edit. All its models,
   including future additions, become available to task editors there.
   They can send task data to the provider and spend your quota. The task
   selector shows the endpoint and gateway owner. Other workspaces and the
   public catalog cannot use the private model by ID.
4. Public release removes workspace grants. A private archive preserves them.
   Disconnect a workspace to stop further use there. The gateway owner can
   withdraw a grant even after leaving. Replace a key without restarting
   workers. Removing it destroys all stored versions and clears grants.
   Revoke the upstream key separately. Previously submitted requests may
   complete. Historical task and model rows remain private.

NVIDIA and [Sybil](https://docs.sybil.com/guides/getting-started) use
Chat Completions. OpenAI and Anthropic Messages are also available.
Operators can allow more HTTPS roots on both API and control using
`GATEWAY_ENDPOINTS={"Team":["openai_compatible","https://models.example/v1"]}`.
Use `anthropic` for Messages. Personal model rows cannot override the root.
The existing installation-wide providers keep their environment credentials.

## Checks

Use a disposable `TEST_DATABASE_URL` because the test suite resets its
schema. Set `TEST_NATS_URL=nats://127.0.0.1:4222` to include real broker
tests. Each test owns a unique pair of streams. Run
`uv run pytest tests/test_broker.py tests/test_worker.py tests/test_control.py tests/test_gateways.py`.
The gateway tests use an HTTP fixture. Run `./scripts/check-openbao.sh`
to check the reader and writer policies on a disposable OpenBao container.
It creates temporary tokens and never calls a model.

## OpenBao setup

Use an initialized, unsealed [OpenBao](https://openbao.org/docs/commands/server/)
service with persistent storage, TLS, backups and a KV v2 mount at
`secret/`. Keep its administrative credentials outside the application.
The server overlay connects to an existing store. Development mode is
only for disposable tests. Install these policies with the operator CLI.

```sh
bao policy write autolab-writer docker/openbao/api.hcl
bao policy write autolab-reader docker/openbao/control.hcl
```

Provide separate short-lived tokens through your secret agent or protected
files readable by the corresponding process (UID 1000 in the image).
Use only the writer policy for the API and only the reader policy for
control. Rotate the files before expiry. The client reads the file on
each request. Never pass the OpenBao administrative token to the app.

Set `GATEWAY_STORE_URL=https://bao.example` on both processes. For local
tests HTTP is allowed only on loopback. Set `GATEWAY_TOKEN_FILE` separately
in each process. For server Compose, supply two file paths outside the
checkout and the shared data mount. Include both Compose files on updates.

```sh
export GATEWAY_WRITER_FILE=/run/autolab/writer
export GATEWAY_READER_FILE=/run/autolab/reader
docker compose -f compose.server.yaml -f compose.gateways.yaml config -q
docker compose -f compose.server.yaml -f compose.gateways.yaml up -d --build
```

Workspace MCP tokens use the same policies. Their binding includes the
workspace, resource, owner, endpoint, contract and tool. The API writes a random reference in PostgreSQL. OpenBao stores the key
and the owner ID, provider ID, protocol and HTTPS root under that reference.
Control checks the workspace grant and binding on every call. Missing
configuration or access fails closed. Never log request bodies at a proxy.
Both roles have access to their operations across the installation. Keep
the control environment trusted.

Database and vault commits are independent. If a DB commit fails after
a successful write, inspect the vault audit trail for an unreferenced
entry. A deleted owner leaves a private, unusable gateway. An operator
must remove orphaned secrets after checking the reference. Migration 0015
blocks downgrade with any account gateways to prevent making private models
public. Do not run pre-0015 code on a database with personal providers.
