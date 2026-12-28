# Image audit · 2026-12-21

## What ran on home-server on 21 December

See [runtime](RUNTIME.md) for the current deployment. The counts below
apply only to the listed images.

Read-only check over Tailscale. The API root returned HTTP 200. All five
containers were running with zero recorded restarts. Mongo reported healthy.
Ollama was active on the host. Model inference was not tested. The server
checkout was be18725. The image has no verified link to that commit.

| Container / tag | Image ID prefix | MB¹ | Process UID | High | Critical |
|---|---|---:|---:|---:|---:|
| api and worker / autolab:latest | 99b1cd18d768 | 585 | 1000 | 76 | 3 |
| postgres / postgres:16-alpine | 3c5c8892d184 | 419 | 70 | 72 | 1 |
| mongo / mongo:8.2 | e0ce8c35124d | 1297 | 999 | 401 | 1 |
| searxng / searxng/searxng:latest | 76b0bf285aca | 383 | 0 | 0 | 1 |

¹ Docker image Size in decimal MB, rounded. Shared layers may overlap.
PostgreSQL 16.15 runs outside the project stack. MongoDB is 8.2.12 and
the application uses Python 3.13.16. The worker uses LOG_STORE=mongo.

Trivy 0.77.0 scanned local copies of the running amd64 images exported by
ID. Counts sum target rows, including repeated dependencies. They measure
scanner matches. No exploitability test was performed. API and worker
count once. The migration job shares their build in Compose.

- The critical Python entries in the app and search reports point to
  certifi (CVE-2026-144304). Check the locked package and bundled copies
  separately. Trivy lists 2026.10.18 as a fixed version.
- Both database images flag Go stdlib in /usr/local/bin/gosu
  (CVE-2025-68121). The affected file is a helper. Check its actual use
  before assigning severity to database operations.
- Eight Mongo command-line tools account for 8 × 45 High matches.
  Deduplicate by advisory and installed package before planning work.
- Separate local arm64 scans of autolab:dev (560 MB), postgres:17-alpine
  (415 MB), mongo:8.2 (1270 MB) and SearxNG (377 MB) gave the same
  counts per role. The local app image predates these UI edits.

## Decisions for the next build

1. Keep the two-stage Dockerfile, npm ci, uv sync --locked --no-dev,
   .dockerignore and unprivileged application user. Node stays in the
   build stage. The Python image still contains uv and its environment.
   Inspect those files when a package appears more than once.
2. Build a candidate with refreshed Python dependencies and base images.
   Record the Git revision and immutable digest for each release. Pin
   the Node, Python, uv, Mongo and SearxNG sources by reviewed digest.
   Tag rollbacks by revision. Track PostgreSQL with the host operator.
   Avoid a major DB upgrade during a routine rebuild.
3. Check all SearxNG processes under a non-root UID in staging. Test
   settings access and a JSON search before enforcing that UID. Compose
   waits only for service start. Add readiness with a bounded timeout.
4. Port 8000 binds IPv4 and IPv6 wildcard addresses. Verify the desired
   LAN and Tailscale access before changing the binding. Check actual
   reachability from both networks. Mongo and search have no published
   server ports. The local development services bind loopback.
5. Scan the candidate, compare advisories, run migrations on restored
   data and exercise task, evidence and review flows. Keep the previous
   image and backup until checks pass. No deployed image was changed.

## Repeat the check

Run on a trusted host with Docker and Trivy. Use the container's image
ID because a tag can move. Keep exports private and delete after scanning.

```sh
docker inspect -f '{{.Image}}' autolab-api-1
docker top autolab-api-1 -eo pid,uid,comm
id=$(docker inspect -f '{{.Image}}' autolab-api-1)
docker image inspect "$id" -f '{{.Architecture}} {{.Size}} {{.Created}}'
trivy image --image-src docker --scanners vuln --severity HIGH,CRITICAL "$id"
```

For offline image transfer use `docker save` and `trivy image --input`.
Record the scan date. New advisory data can change counts for the same ID.
