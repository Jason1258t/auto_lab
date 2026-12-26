# Task delivery and personal gateways

Implemented locally on 2026-12-26. Requires migration 0015 for gateways.
See [runtime](RUNTIME.md) and [the container diagram](C4_CONTAINERS.md).

## Decision and scope

Workers used to search the same SQL queue every three seconds. A per-model
queue inside each worker could not protect one GPU across processes. We
chose NATS JetStream for pull delivery, shared limits and a separate stream
of events in one service. A SQL-only queue was simpler to deploy but gave
no independent event stream. A custom dispatcher that tracked every busy
worker would duplicate the broker's delivery and timeout state.

PostgreSQL owns tasks, permissions, progress, results and evidence. NATS
holds replaceable delivery messages and short-lived operational events.
OpenBao holds personal API keys. The engine has no dependency on either
service.

```mermaid
sequenceDiagram
    participant A as FastAPI
    participant D as PostgreSQL
    participant J as JetStream
    participant W as Free worker
    participant S as OpenBao
    participant M as Model API
    A->>D: Commit queue or rejected review
    A->>J: Publish task ID and previous start to pool
    W->>J: Pull one job
    J-->>W: Deliver if pool has capacity
    W->>D: Guard task and verify queued status, run and pool
    W->>J: Running event
    loop Each model call
        W->>D: Check task and workspace grant
        opt Personal gateway
            W->>S: Read credential by opaque reference
            S-->>W: Key bound to owner, provider, API and root
        end
        W->>M: Generate through selected adapter
        W->>D: Record attempt and result
    end
    W->>D: Commit status
    W->>J: Report outcome
    W->>D: Release guard
    W->>J: Acknowledge delivery
```

## Delivery and failure handling

- Start the API to provision the streams and one durable pull consumer
  per pool. Workers fetch one message at a time. A faster worker becomes
  available sooner. The pool limit is the total number of unacknowledged
  jobs across its workers. It counts whole pipelines, including web steps.
- The API hands a committed change to a bounded in-process queue. At
  startup, on connection recovery and every 60 seconds it repairs orphaned
  runs and checks queued rows. This covers a crash after commit, a full
  notification queue and a broker outage. A repair scan sends one conditional
  publish per queued row, so a very large backlog needs a paged outbox.
- Job subjects are `autolab_v1_jobs.<pool>.<task_id>.<run>`. The body is
  empty. The run is `new` or the previous UTC start time in microseconds
  (calendar digits). An expected last subject sequence of zero suppresses
  duplicates while a job is outstanding. The worker checks the same run,
  route and status under a row lock before changing the start time.
  Stale jobs are acknowledged. A busy advisory lock delays redelivery.
- The worker keeps a separate transaction for the task guard. Reserve one
  extra PostgreSQL connection per active worker. The worker renews the
  delivery every 10 seconds. With no ACK or renewal for 30 seconds the
  broker can redeliver. Recovery resets interrupted steps and fails
  interrupted calls only for tasks without a live guard. Pipeline failures
  are recorded and acknowledged. Unexpected process failures leave the
  delivery outstanding. A lost DB guard can still allow repeated external
  calls. Fencing each write is future work.
- Cancellation commits in the API. The worker checks cancellation at
  step and model boundaries. It cannot retract a request already sent.
- `autolab_v1_events.<status>` contains task ID, status, event time and,
  where available, pool, worker and run. Retention is 24 hours or 16 MiB.
  Events can arrive out of order, be duplicated or be missing after
  interruption. Use the task API for authoritative state. The browser
  still polls that API. The job stream rejects new writes above 64 MiB.
- Use one private broker per installation. The local port binds to
  loopback. Server Compose uses an internal network and a named volume.
  These examples trust local clients. Do not publish this port externally.
  A single broker can interrupt dispatch. Restore compatible DB and file
  backups together and start a fresh broker after a DB restore.

## Configure and inspect a pool

Default settings put every model in a single pool with one slot.
For a separate GPU and hosted APIs, set the same values on API and workers.
Use real provider IDs from your installation. This example keeps provider
1 on a GPU and routes others to the default pool.

```dotenv
POOL_LIMITS={"default":3,"gpu":1}
PROVIDER_POOLS={"1":"gpu"}
```

Restart API and workers together after changing routes. Drain active and
queued work before removing a pool. Start at least one worker per pool.
On a development machine use separate terminals for the following commands.
Repeat the default worker command for up to three concurrent hosted jobs.

```sh
WORKER_POOL=gpu uv run autolab-worker
WORKER_POOL=default uv run autolab-worker
uv run autolab queues
uv run autolab queues --watch
```

Watch replays retained events and follows new ones. A nonzero pending count
with no waiting pulls and no active jobs suggests that a worker is missing.
Waiting pulls are requests, not a worker registry. A mismatch between
worker and broker capacity stops that worker from pulling. Check API logs
if a consumer is missing. Do not run older SQL polling workers alongside
the broker pool. The direct SQL helper remains for the offline database
course demo and isolated tests.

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
4. Disconnect a workspace to stop further use there. The gateway owner can
   withdraw a grant even after leaving. Replace a key without restarting
   workers. Removing it destroys all stored versions and clears grants.
   Revoke the upstream key separately. Previously submitted requests may
   complete. Historical task and model rows remain private.

NVIDIA and [Sybil](https://docs.sybil.com/guides/getting-started) use
Chat Completions. OpenAI and Anthropic Messages are also available.
Operators can allow more HTTPS roots on both API and worker using
`GATEWAY_ENDPOINTS={"Team":["openai_compatible","https://models.example/v1"]}`.
Use `anthropic` for Messages. Personal model rows cannot override the root.
The existing installation-wide providers keep their environment credentials.

## Checks

Use a disposable `TEST_DATABASE_URL` because the test suite resets its
schema. Set `TEST_NATS_URL=nats://127.0.0.1:4222` to include real broker
tests. Each test owns a unique pair of streams. Run
`uv run pytest tests/test_broker.py tests/test_worker.py tests/test_gateways.py`.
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
bao policy write autolab-reader docker/openbao/worker.hcl
```

Provide separate short-lived tokens through your secret agent or protected
files readable by the corresponding process (UID 1000 in the image).
Use only the writer policy for the API and only the reader policy for
workers. Rotate the files before expiry. The client reads the file on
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

The API writes a random reference in PostgreSQL. OpenBao stores the key
and the owner ID, provider ID, protocol and HTTPS root under that reference.
The worker checks the workspace grant and binding on every call. Missing
configuration or access fails closed. Never log request bodies at a proxy.
Both roles have access to their operations across the installation. Keep
the worker environment trusted.

Database and vault commits are independent. If a DB commit fails after
a successful write, inspect the vault audit trail for an unreferenced
entry. A deleted owner leaves a private, unusable gateway. An operator
must remove orphaned secrets after checking the reference. Migration 0015
blocks downgrade with any account gateways to prevent making private models
public. Do not run pre-0015 code on a database with personal providers.
