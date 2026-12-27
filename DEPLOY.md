# Deploy (test server)

Server: `master@home-server` (Ubuntu, GTX 1650 4 GB). Login with an SSH
key only. Files: `compose.server.yaml`.

What runs where:

| Part | Where |
|---|---|
| PostgreSQL 16 | existing container `postgres` (`/opt/postgres`), database `autolab`, role `autolab_app` |
| Ollama | on the host (systemd), port 11434 |
| api, control, worker, NATS JetStream, MongoDB, SearxNG | `~/autolab`, `docker compose -f compose.server.yaml` |

Open **`http://home-server:8000`** in a browser: the API also serves the
web app (built into the image), so the app and the API share one address.
API docs: `http://home-server:8000/docs`. Use Tailscale. The host used to be
called `test1a` on the LAN. Port 8000 binds to all host interfaces.
Check firewall rules separately. The app still uses HTTP.

## First time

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
   # Plain HTTP on the home network: without this the browser drops the
   # refresh cookie and you are logged out after 15 minutes or a reload.
   # Remove it when HTTPS exists.
   COOKIE_SECURE=false
   ```
   No `CORS_ORIGINS` needed: the app comes from the same address as the
   API.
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
docker compose -f compose.server.yaml build api
docker compose -f compose.server.yaml stop api worker control
docker compose -f compose.server.yaml up -d --no-build   # migrations run first
```

Check the commit, image IDs, migration and pipeline sync.

```bash
git rev-parse HEAD origin/main
docker compose -f compose.server.yaml ps -a
docker inspect -f '{{.Name}} {{.Image}}' autolab-api-1 autolab-control-1 autolab-worker-1
docker exec postgres psql -U admin -d autolab -c 'SELECT version_num FROM alembic_version'
curl -fsS http://127.0.0.1:8000/api/v1/pipelines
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
docker compose -f compose.server.yaml ps
docker compose -f compose.server.yaml logs -f control worker
```
