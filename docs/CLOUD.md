# Workspace containers

Migration 0017 adds an optional Docker host to the [workspace cloud](EXTENSIONS.md).
Existing catalog tools, HTTPS MCP connections, SearxNG and manifest v1
continue to work with the host disabled. No generated model code runs here.

## Try it locally

1. Start the development services as in [DEVELOPMENT.md](../DEVELOPMENT.md).
   Apply `uv run alembic upgrade head` to the development database.
2. In the repository root, set `export CLOUD_SOCKET="$PWD/.cloud/host.sock"`
   in **both** the API and Control shells before starting them. You can put
   the same absolute path in the app's local `.env`. Use a private directory.
3. Create a workspace. For a URL ending in `/workspaces/7`, run
   `scripts/cloud-dev.sh 7` from the repository root in another shell.
   Use `scripts/cloud-dev.sh 7,12` to grant both workspaces access.
   The script builds the trusted Python runtime and an uppercase plugin.
   It uses the local database setting and the current Docker context.
   Use a separate development database and Docker engine. Keep the process running.
4. Sign in as the owner on localhost or HTTPS. Open **Settings → Containers
   → New container**. Choose a contract, a unique name and a runtime.
   Save, start and wait for **Running** or **Ready on demand**. Use **Test run**
   with sample data. Editors can select a ready resource under **New task →
   Workspace resources**. They cannot read the stored Python source through the API.
5. Stop a deployment to block new calls. Remove it if no task references it.
   To change code or an image, save a new resource name. A draft pins the
   original ID. Starting a new version never changes old tasks.

## Tool contracts

Python runs in the image built from [docker/cloud](../docker/cloud/Dockerfile).
Enter up to 65,536 characters. The standard library is included. Put additional
libraries or read-only indexes in a prepared image. Never embed credentials.
Source is stored as plain text in PostgreSQL and included in database backups.
A program can return its own source or data in its output.

- **Plugin** receives the full task input. Return a non-empty string within
  the limit. The form creates a v2 manifest such as
  `{"version":2,"input":"research.survey_terms","max_chars":1000}`.
  Select it with research 2.0.0. Only steps using that context receive it.
  Each call starts a fresh container and waits for exit code zero.

  ```python
  def run(text):
      return "\n".join(dict.fromkeys(text.splitlines()))[:1000]
  ```

- **MCP context** exposes a named tool without arguments. Select it as the
  project input of code 2.0.0. Existing context snapshots still apply.

  ```python
  def run():
      return {"text": "Use standard library modules only."}
  ```

- **MCP search** searches local data. Web access uses a separate approved
  service, a registered HTTPS server or the built-in SearxNG fallback.

  ```python
  def run(query, limit):
      docs = [{"title": "Python", "url": "https://docs.python.org/3/"}]
      return {"results": [d for d in docs if query.lower() in d["title"].lower()][:limit]}
  ```

A **prepared image** uses its fixed entrypoint. A plugin reads one JSON line
with the field `text`, writes one JSON line with the same field and exits.
See the [example image](../docker/cloud/Dockerfile.example). An MCP image runs
an MCP stdio server with newline-delimited JSON-RPC, protocol 2025-06-18,
`initialize`, `notifications/initialized`, `tools/list` and `tools/call`.
The configured name must appear on the first page. Return the corresponding
dictionary above in `structuredContent`. Reserve stdout for the protocol.
Only the configured tool can be called. Server requests for client features
such as sampling are unsupported. Tools in one MCP process can retain state
between calls in the same workspace until stop. Treat output as untrusted.

## Operator setup

The cloud host is a trusted service with Docker control. Use a dedicated
engine for this workload. Keep the main server Docker socket out of the
deployment. Ordinary Linux containers share a kernel. Use an isolated VM
or an additional sandbox runtime for untrusted authors. Set
`CLOUD_RUNTIME=runsc` only on an engine configured for it. Never grant
untrusted users access to the engine or the host's private Unix socket.

Use one host per installation. Choose a stable, unique `CLOUD_INSTANCE`
per engine and a private socket directory shared with API and Control only.
The supervisor reads deployment state once a second and checks PostgreSQL
again for each call. It needs only the following grants for a dedicated
login, in addition to connection and schema access.

```sql
GRANT SELECT ON workspace_containers TO autolab_cloud;
GRANT SELECT (id, workspace_id, kind, content) ON workspace_resources TO autolab_cloud;
GRANT SELECT (id, owner_id, archived_at) ON workspaces TO autolab_cloud;
```

Build or load reviewed images on the dedicated engine first. Read the
immutable local image ID with `docker image inspect NAME --format '{{.Id}}'`.
Tags and registry manifest references cannot be entered through the web UI.
Images must support UID 65532, a read-only root and working directory
`/tmp`. Images with declared volumes are rejected. Only the trusted Python
runner image may use kind `python`. Use `plugin`, `mcp_search` or `mcp_context`
for prepared images. Set `workspaces` to an explicit list of IDs, or to
JSON null for a shared tool. Restart the host after editing the catalog.
Keep old approved IDs for pinned tasks.

For the optional Linux overlay, put the following settings in a private
`.env.cloud`. Replace the example connection and image ID.

```dotenv
CLOUD_DATABASE_URL=postgresql+psycopg://autolab_cloud:PASSWORD@postgres:5432/autolab
CLOUD_INSTANCE=science_room
CLOUD_IMAGES=[{"name":"Python 3.13","kind":"python","image_id":"sha256:REPLACE_WITH_64_HEX_DIGITS","workspaces":[7]}]
```

Create `/run/autolab-cloud` with owner 1000 and mode 0700 at boot, or set
`CLOUD_IPC_DIR` to an equivalent private directory. Set `CLOUD_DOCKER_SOCKET`
to the dedicated engine socket and `CLOUD_DOCKER_GID` to its numeric group
in the Compose environment. Use the same overlay on each update.
The API and Control mount the IPC directory read-only. The worker and tool
containers have neither socket. This feature needs HTTPS or localhost for
source transfer and test inputs. See [DEPLOY.md](../DEPLOY.md) before upgrading.

```sh
docker compose -f compose.server.yaml -f compose.cloud.yaml config --quiet
docker compose -f compose.server.yaml -f compose.cloud.yaml up -d --build
```

## Lifecycle and limits

- Only owner start and stop requests change the desired state. Archive stops
  tools. Public release revokes the previous owner binding. A new owner
  cannot use that code. Deleting a workspace removes its deployment rows.
- The host recreates enabled MCP servers on startup. It sweeps its own
  labeled containers on startup, at shutdown and every 30 seconds. A hard
  host failure can leave containers until recovery. New calls fail closed.
  A failed MCP handshake or call needs **Stop → Start**. An offline stop
  records the request in PostgreSQL. Check the engine during an outage.
- Maximum three running MCP servers per workspace and eight per host.
  At most two plugin calls run at once, one per deployment. For a busy reply
  before execution, Control retries up to six times with delays of 0.5,
  1, 2, 4, 4 and 4 seconds. It saves the first successful context for
  restarts and revisions. Other host errors stop preparation. Each call
  or startup has ten seconds.
  Each protocol frame is limited to 512 KiB. Invalid results fail the call.
- Containers have no network, published ports, host mounts or app secrets.
  They run with no capabilities, no privilege escalation, read-only root,
  16 MiB temporary space, 32 processes, 128 MiB memory and half a CPU.
  Container logs are disabled. Keep reviewed images free of secrets.
- To disable hosting, stop deployments first. Stop the supervisor and
  verify the engine has no containers with label `org.autolab.cloud=INSTANCE`.
  Rollback of 0017 requires an empty deployment table or a matching backup.

## Real Docker test

Use only a disposable TEST_DATABASE_URL. The test suite resets that database.
Build the two development images first (the development script above does this).

```sh
export TEST_CLOUD_PYTHON=$(docker image inspect autolab-cloud:local --format '{{.Id}}')
export TEST_CLOUD_PLUGIN=$(docker image inspect autolab-cloud-example:local --format '{{.Id}}')
uv run pytest -q tests/test_containers.py
```

### Prepared FastMCP image

The [small server](../docker/cloud/fastmcp/server.py) uses the MCP Python
SDK and exposes one context tool named `notes`. Its default entrypoint
starts the stdio server. The test checks the actual container policy,
initializes the session, lists tools, calls `notes` twice on the same
server and verifies removal. The single test below needs no test database.

```sh
docker build --provenance=false -t room-prepared-fastmcp:verify docker/cloud/fastmcp
export TEST_CLOUD_FASTMCP=$(docker image inspect room-prepared-fastmcp:verify --format '{{.Id}}')
uv run pytest -q tests/test_containers.py::test_prepared_fastmcp
docker image rm room-prepared-fastmcp:verify
unset TEST_CLOUD_FASTMCP
```

To test through the UI, keep the image until the deployment is removed.
Approve the local image ID with kind `mcp_context` for the target workspace.
Set the tool name to `notes`. The expected text is `From prepared FastMCP`.
