# Deploy (test server)

Server: `master@home-server` (Ubuntu, GTX 1650 4 GB). Login with an SSH
key only. On the existing server use `~/.config/autolab/extension/compose`
for all application updates. Running the base Compose file alone would
drop the site settings, secret mounts and workspace tools.

What runs where:

| Part | Where |
|---|---|
| PostgreSQL 16 | existing container `postgres` (`/opt/postgres`), database `autolab`, role `autolab_app` |
| Ollama | on the host (systemd), port 11434 |
| api, control, worker, NATS JetStream, MongoDB, SearxNG, cloud | `~/autolab` with gateway, cloud and site overlays |
| OpenBao and the KVM guest | Separate Compose projects in `~/.config/autolab/extension` |
| HTTPS, redirect, certificate and token renewal | systemd user services with lingering enabled |

On Tailscale, [open the app](http://home-server:8000). Bookmark the final
`https://home-server.<tailnet>.ts.net:10443` address. The API docs are at
`/docs` on the same origin. Port 8000 redirects GET and HEAD and rejects
other methods. API clients must use HTTPS directly. Only the local TLS
proxy forwards to `127.0.0.1:18087`. Both public listeners bind to the
Tailscale addresses. Check the user service instances after an IP change.

## Live extensions

The private operator directory contains the site configuration and a
README for recovery. Keep it and `.env.cloud` outside version control.
The wrapper combines `compose.server.yaml`, `compose.gateways.yaml`,
`compose.cloud.yaml`, `cloud.yaml` and `site.yaml` in this order.

- OpenBao uses private TLS and single-node Raft. The API has a writer,
  Control has a reader and the backup job has a separate token.
  The local static seal key permits automatic restart. A host compromise
  can expose both data and key. Keep separate recovery material off host.
  Check token renewal every six hours and daily Raft snapshots under
  `~/autolab-backups/bao` (14 days). Back up the database, files and
  secret store together before upgrades. Copy backups off host.
- The [supervisor](docs/CLOUD.md) uses a restricted SQL role and the
  guest engine socket. Never substitute the main server Docker socket.
  Approved images live on a read-only guest disk. Runtime changes are
  temporary. Preserve pinned image IDs when replacing the disk.
- After a base image change, refresh the site's combined public and
  private CA bundle from the new API image. Check the Python path in
  `site.yaml` and build the supervisor from the same revision as the API.
  The private `build-release` script builds tagged candidates from
  `git archive`. This keeps files readable by the non-root image users
  even when the checkout has mode 0600 files. It does not activate images.

## First time on a separate server

1. Database role (once). The password is generated on the server and
   only written into `~/autolab/.env`:
   ```bash
   docker exec -i postgres psql -U admin -d autolab <<SQL
   CREATE ROLE autolab_app LOGIN PASSWORD '<generated>';
   ALTER DATABASE autolab OWNER TO autolab_app;
   SQL
   ```
2. Code: `git clone https://github.com/Jason1258t/auto_lab.git ~/autolab`
3. `~/autolab/.env` (mode 600):
   ```
   DATABASE_URL=postgresql+psycopg://autolab_app:<password>@postgres:5432/autolab
   JWT_SECRET=<48 random bytes>
   LOG_STORE=mongo
   MONGO_URL=mongodb://mongo:27017
   SEARXNG_URL=http://searxng:8080
   SEARXNG_SECRET=<random>
   COOKIE_SECURE=true
   ```
   No `CORS_ORIGINS` needed: the app comes from the same address as the
   API. Set up a trusted HTTPS proxy first. Override the base port
   binding to listen on loopback and trust only your proxy for forwarded headers.
4. [Provision the registration token](docs/DISPATCH.md#configure-and-inspect-a-pool)
   and set the absolute `WORKER_TOKENS_DIR` path. Run
   `mkdir -p data && docker compose -f compose.server.yaml up -d --build`
5. Point the ollama provider to the host (once):
   ```bash
   docker exec -i postgres psql -U admin -d autolab <<SQL
   UPDATE model_providers SET base_url = 'http://host.docker.internal:11434' WHERE name = 'ollama';
   SQL
   ```
6. First admin: sign up in the app, then
   `docker compose -f compose.server.yaml exec api autolab create-admin <user_id>`
   (user 1 is the first account).
7. Add a model in the app: **Admin → Models → Add model** (for example
   `qwen2.5:3b`, context 32768), and pull it on the host:
   `ollama pull qwen2.5:3b`.

## Update

For worker protocol v2 deploy web, API, control and worker together.
Task requests now include provider and model IDs. By default control must
reach each configured provider, including a host Ollama service. For
worker-side execution follow [provider placement](docs/DISPATCH.md#provider-selection-and-placement).

Before the first control release, provision one registration token per worker
and stop the previous API and workers after draining jobs. Start the new
API, control and worker together. The optional OpenBao overlay now mounts
its reader on control. Verify `docker compose -f compose.server.yaml exec api autolab workers`
and check the worker ID, pool and free memory. Use the same overlay on
all subsequent updates if personal gateways are enabled.

For 0022, follow the backup and idle checks below. Apply 0022 and verify
the comparison and tree endpoints before allowing writes. Check both
open and result-only publications as a guest. Recheck a public archive.
Existing article snapshots have no inferred parent. A downgrade removes
the new article-to-workspace links. Saved files and tasks survive.

For 0021, check for active tasks and hosted containers before stopping
writers. Save both image IDs, site settings and matched PostgreSQL,
data, MongoDB and OpenBao backups. Verify their checksums. Apply 0021
and start API, Control, worker and supervisor from the same source.
Compare row counts and the served schema with the generated client.
Check that a private article has no method and a public archive offers
a fork. Old work inputs and resource texts start hidden. Use a disposable
lab for writes. Downgrade loses origin links and sharing choices. Check
[research reuse](docs/REPRODUCTION.md) before restoring a backup.

For 0020, check that no tasks are running or queued. Save the current
image IDs, site overlays, database, files and log store. Verify the
OpenBao snapshot. Apply the migration before starting the new API.
Check article search, quote counts, rating order, public archives and
signed-in community versions. Keep the existing site wrapper. Downgrade
drops ratings and attribution links and requires no agent profiles.
Prefer restoring the matched backup if the release must be reversed.

Upgrade through 0019 before starting the matching API and Control.
0019 adds nullable timestamps for queue entry and registered MCP calls.
Old rows have no invented times. A downgrade drops these observations.
For migration 0018 follow [the upgrade notes](docs/TASK_LIFECYCLE.md#upgrade-notes).
Drain tasks, stop writers and back up the database and data together.
Upgrade web, API, Control, workers and the optional cloud host together.
Older web clients omit the required review revision. Check the interruption
budget on both API and Control. Verify the queue, a revised result and
file cleanup before opening access. Rolling back may require a backup.

For migration 0017, drain jobs, back up PostgreSQL and upgrade API,
Control and web together. Hosting is opt-in. Follow the [container
guide](docs/CLOUD.md) to set up a dedicated Docker engine, limited SQL
login, image catalog and optional `compose.cloud.yaml` overlay. Check
start, test, task selection and stop before granting more workspaces.
Stop the supervisor before rollback. Downgrade requires an empty
workspace_containers table or restoration of the matching backup.

For migration 0016, drain jobs, back up PostgreSQL, data and OpenBao,
then upgrade the API, control and web client together. Use the OpenBao
overlay for authenticated workspace MCP servers as well as account keys.
Configure [shared tools](docs/EXTENSIONS.md#approved-catalog) on control.
Check Settings, the approved catalog and task input previews. Downgrade
is blocked while custom MCP resources or plugins remain. Restore the
matching backup if task history pins those resources.

For migration 0015, drain the previous queue, back up PostgreSQL and
shared files and stop both old processes first. Check the [pool settings
and OpenBao overlay](docs/DISPATCH.md) before enabling personal gateways.
Verify `docker compose -f compose.server.yaml exec api autolab queues`.
The original HTTP URL cannot receive keys. Use HTTPS or a localhost
SSH tunnel. Do not start older code once personal providers exist.

For the update from 0009 to 0014, back up PostgreSQL, the model logs,
the data directory and the environment file first. Keep the old image.
Wait for queued and running tasks to finish. Stop the old API and worker
before applying migrations. Do not mix worker versions.

```bash
cd ~/autolab && git pull --ff-only
X="$HOME/.config/autolab/extension"
site="$X/compose"
"$X/build-release"
# Set tag to the printed candidate tag. Keep the current tag for rollback.
docker tag autolab:latest "autolab:before-${tag:?set the candidate tag}"
cp "$X/cloud.yaml" "$X/cloud.before-$tag"
sed -i "s|image: autolab-cloud-host:.*|image: autolab-cloud-host:$tag|" "$X/cloud.yaml"
"$site" config --quiet
"$site" stop api worker control cloud
docker tag "autolab:$tag" autolab:latest
"$site" up -d --no-build   # migrations run first
```

Check the commit, image IDs, migration and pipeline sync.

```bash
git rev-parse HEAD origin/main
~/.config/autolab/extension/compose ps -a
docker exec autolab-bao bao status
systemctl --user list-timers 'autolab-*'
docker inspect -f '{{.Name}} {{.Image}}' autolab-api-1 autolab-control-1 autolab-worker-1
docker exec postgres psql -U admin -d autolab -c 'SELECT version_num FROM alembic_version'
curl -fsS http://127.0.0.1:18087/api/v1/pipelines
```

For PR #87 expect revision 0019. Check that the library loads after
sign-in. Confirm a live worker in the default pool and check one complete
run with a review and a readable call log. On a new JetStream volume,
Control can report a temporary delivery error until the API creates the
consumer. It retries in three seconds. If this continues, check API
startup and broker access before queueing work. If the
upgrade fails, keep writes stopped and restore the matching database,
files and image together. Synced pipeline versions can block downgrades.

The image build also builds the web app (Node stage in the `Dockerfile`),
so the first build after a frontend change takes a minute longer.

## Keep the server alive: limits for Ollama

A big model (14B and more, mostly on CPU) can take all CPU and RAM. These
limits keep the server usable: Ollama is slowed down, or killed and
restarted, instead of the whole machine freezing. They need sudo, so run
them yourself:

```bash
sudo mkdir -p /etc/systemd/system/ollama.service.d
sudo tee /etc/systemd/system/ollama.service.d/limits.conf >/dev/null <<'LIMITS'
[Service]
# One model in memory and one request at a time (the worker sends one
# call at a time anyway); unload a model after 10 idle minutes.
Environment="OLLAMA_MAX_LOADED_MODELS=1"
Environment="OLLAMA_NUM_PARALLEL=1"
Environment="OLLAMA_KEEP_ALIVE=10m"
# At most 9 of 12 CPU threads: SSH, Postgres and the API stay responsive.
CPUQuota=900%
# RAM: 14 GB total, about 2.5 GB for everything else. Above MemoryHigh
# the kernel slows Ollama down; at MemoryMax Ollama is killed (systemd
# starts it again), and the server lives.
MemoryHigh=10500M
MemoryMax=11500M
# Lower priority than everything else.
Nice=10
IOWeight=50
LIMITS
sudo systemctl daemon-reload
sudo systemctl restart ollama
systemctl show ollama -p CPUQuotaPerSecUSec -p MemoryHigh -p MemoryMax
```

Check: run a task with a 14B model and watch `top` and `free -h`; SSH
should stay fast. A model that needs more memory than `MemoryMax`
(mistral-small:22b needs about 9.5 GB of RAM besides the GPU) fails its
calls, and the step says "the model did not answer". To undo: delete
`limits.conf`, then `daemon-reload` and restart.

## Look around

```bash
~/.config/autolab/extension/compose ps
~/.config/autolab/extension/compose logs -f control worker cloud
```
