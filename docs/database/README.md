# AutoLab · database course demo

**Question.** How can a reviewer trace a generated claim to an exact quote,
even when a model request fails and a second attempt succeeds?

Start with [the small ER diagrams](relations.md). Use the
[full diagram](../../er_diagram.md) for questions. PostgreSQL owns accounts,
permissions, task state and evidence. Markdown and uploads live on disk.
The optional Mongo store holds large model logs keyed by call ID.

## Prepare and run

From the repository root, start Docker and check the local image and Python
dependencies while online.

```sh
docker image inspect postgres:17-alpine >/dev/null || docker pull postgres:17-alpine
uv sync --locked
./scripts/db-demo.sh
```

Rehearse the last line once before presenting. It runs offline with a cached
image and uv dependencies. It creates a new container with a random loopback
port and no project mounts. It creates three databases inside it and removes
the container on exit. Never run [demo.sql](demo.sql) against application
data. The fixtures are synthetic and the exercise includes deletes.
Rollback restores rows but does not rewind identity sequences.

The demo needs no UI, Tailscale, Ollama or MongoDB. PostgreSQL 17 is the
local course environment. The test server runs PostgreSQL 16.

## Five-minute walkthrough

| Time | Show | Explain |
|---|---|---|
| 0:00 | Diagram 1 | One user can have two roles. The key is the whole triple. |
| 0:40 | Diagram 4 and query 3 | Follow task → work → revision → source → quote. A URL is unique within one revision. |
| 1:25 | Report 4 | Two attempts, one response. LEFT JOIN preserves failures. AVG ignores NULL. The mean is 60 tokens, not 30. |
| 2:00 | Checks 5 | Duplicate role, missing step and rejection without a comment fail inside PostgreSQL. Read SQLSTATE. |
| 2:45 | Savepoint 6 | Deleting a task removes evidence and queues two log deletions. Rollback restores two quotes and removes both requests. |
| 3:35 | Plans 7 | Five queued rows in 10,001 tasks. Compare the partial index with a controlled sequential scan. |
| 4:25 | Test 8 | Session A locks the oldest row. B takes the next. After A rolls back, B takes the first. |

## Keys and normalization

- **1NF.** Store each role assignment and quote as its own row. Never put
  comma-separated role names in a user record. The demo builds that string
  only for display. JSONB holds variable request parameters, not foreign keys.
- **2NF.** In task_steps, step_index starts again for each task. Its status
  depends on (task_id, step_index). A task title depends only on task_id and
  stays in tasks. The composite FK on llm_calls checks the exact pair.
- **3NF.** A model determines its provider. The provider determines its
  adapter. Store the adapter once in model_providers. Copying it into every
  model would allow inconsistent updates. A model URL can override the
  provider URL, so those two fields have different meanings.
- **Candidate keys.** pipeline_versions has an identity PK and unique pairs
  (pipeline_id, version_code) and (pipeline_id, version_name). Versions
  from different pipelines can share a name.
- **Optional one-to-one.** works.task_id and llm_responses.call_id are both
  PKs and FKs. They prevent a second child. The parent can exist without one.

These are dependency examples. A full normal-form proof would require the
complete set of business dependencies for every relation.

## Questions worth preparing

**Can the DB prove a generated claim is true?** No. A quote must reference
a source, which must reference a work. A non-null string can still be empty.
The application checks the text and the reviewer evaluates the claim.
The schema alone cannot force every Markdown sentence to have a quote.

**Why use a trigger?** Deleting a call can happen through a cascade.
The trigger writes its ID to log_deletions in the same transaction. An FK
back to the deleted call would defeat that purpose. Control deletes the
external log after commit and can retry. No distributed transaction is assumed.

**Why different delete actions?** A workspace with tasks cannot disappear
(RESTRICT). A quote has no independent meaning without its source (CASCADE).
Removing a user clears ownership without removing the lab (SET NULL).
Audit rows keep historical IDs without a live FK.

**Why a partial index?** Most tasks in this fixture are inactive. The index
contains queued and running rows. It filters by status but does not supply
the full order by created_at and id. PostgreSQL still sorts the candidates.
The comparison disables index paths locally to illustrate the alternative.
Do not infer a production speedup from one warm-cache run.

**What remains outside the transaction?** A Markdown file write cannot
roll back with PostgreSQL. A possible improvement is a new immutable file
and an atomic change of the DB pointer together with its evidence.
In this SQL exercise SKIP LOCKED protects the claim only. The runtime now pulls from [JetStream](../DISPATCH.md). A separate advisory lock protects running tasks
from recovery by another worker. A lost session still needs fencing.

## Reproducible checks

The [runner](../../scripts/db-demo.sh) compares normalized schema dumps from
Alembic and the standalone SQL snapshot, then checks five seed catalogs.
It excludes alembic_version, ownership, grants and dump restrict tokens.
The [diagram checker](../../scripts/check_db_diagrams.py) checks table and
column names in both formats and FK endpoints and delete rules in DBML.
It does not parse every type, annotation or Mermaid cardinality.
The final tests compare ORM metadata, exercise downgrade and upgrade,
verify role seeds and run concurrent sessions and workers. See [historical sample output](run.txt). For current counts use the schema section below.

## Extension exercise · migrations 0010 through 0012

Compare a private library item, a community release and a workspace
resource. Copying is deliberate. Withdrawing the release must not delete
the private original or invalidate a running task. A library revision is
unique by owner, kind, name and version. A community package has a stable ID
and a unique author, kind and original name. Each release is unique by
package and version. The package_stars table links users to packages.
Its composite primary key prevents duplicate stars. Query 2c aggregates
stars and versions separately to avoid counting the same star twice. No insert trigger publishes private content.

The task_resources bridge has a composite primary key and two composite
foreign keys. workspace_id is functionally dependent on task_id and also
on resource_id. This is deliberate redundancy for tenant isolation.
Do not claim every table is in 3NF. The alternative is to remove this
column and enforce the invariant with a trigger or application logic.
The demo attempts an illegal cross-workspace attachment and catches 23503.

## Pipeline versions and starter resources

Migrations 0013 and 0014 seed refactor and search_plan. Migration 0015 adds account_gateways
and workspace_gateways for 36 tables. Migration 0016 adds workspace_mcp_servers
and a plugin kind for 37 tables. Migration 0017 adds workspace_containers
for 38 tables, 219 columns and 51 foreign keys. Migration 0018 adds
work_revisions and task_file_deletions. At 0018 there are 40
tables, 229 columns and 54 foreign keys. Migration 0019 adds a queue timestamp and two MCP timestamps for **40 tables, 232 columns and 54 foreign keys**. See [retention and rollback](../TASK_LIFECYCLE.md).
The sample run predates 0015. Control registers 19 built-in YAML
files for seven runnable pipelines. Three additional catalog names have
no built-in file. A task pins one release and zero or more workspace
copies. The release defines which steps can receive each copy.
Use the following query after Control sync on a fresh installation.

```sql
SELECT p.name, count(v.id) AS releases,
       count(DISTINCT v.file_hash) AS distinct_files
FROM pipelines AS p
LEFT JOIN pipeline_versions AS v ON v.pipeline_id = p.id
GROUP BY p.id, p.name
ORDER BY p.name;
```

The left join retains catalog names with zero releases. The standalone
demo checks seeds before worker sync, so all counts there are zero.
A downgrade that deletes a pipeline with registered versions is blocked
by the foreign key. Never delete task history to force a downgrade.
