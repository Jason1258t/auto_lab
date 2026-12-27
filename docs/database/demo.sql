-- Run with scripts/db-demo.sh on its empty, disposable server only.
\set ON_ERROR_STOP on
\pset footer off
\echo '1. Live PostgreSQL catalog (excluding Alembic bookkeeping)'
SELECT current_setting('server_version') AS postgres, version_num AS migration FROM alembic_version;
SELECT count(*) AS tables, sum(n) AS columns
FROM (
  SELECT table_name, count(*) AS n FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name NOT IN ('alembic_version', 'llm_step_budgets')
  GROUP BY table_name
) AS inventory;
SELECT contype, count(*) FROM pg_constraint
WHERE connamespace = 'public'::regnamespace AND conrelid <> 'alembic_version'::regclass
GROUP BY contype ORDER BY contype;

BEGIN;
DO $$
BEGIN
  IF current_database() <> 'demo' OR EXISTS (SELECT FROM users) OR EXISTS (SELECT FROM tasks) THEN
    RAISE EXCEPTION 'Run scripts/db-demo.sh on its disposable server';
  END IF;
END $$;
\echo '2. Synthetic fixture. One person has two roles in one lab.'
INSERT INTO users (username, email, display_name)
VALUES ('sam', 'sam@example.test', 'Sam') RETURNING id AS person \gset
INSERT INTO workspaces (name, visibility, owner_id)
VALUES ('Library', 'public', :person) RETURNING id AS lab \gset
INSERT INTO memberships
SELECT :lab, :person, id FROM roles WHERE name IN ('editor', 'reviewer');
SELECT u.username, w.name, string_agg(r.name, ', ' ORDER BY r.name) AS roles
FROM memberships m JOIN users u ON u.id = m.user_id
JOIN workspaces w ON w.id = m.workspace_id JOIN roles r ON r.id = m.role_id
GROUP BY u.id, w.id;

INSERT INTO models (provider_id, name, context_length)
SELECT id, 'demo', 4096 FROM model_providers WHERE name = 'ollama' RETURNING id AS model \gset
INSERT INTO pipeline_versions (pipeline_id, version_name, version_code, file_path, file_hash)
SELECT id, 'demo', 1, 'fixture.yaml', repeat('0',64) FROM pipelines WHERE name = 'research'
RETURNING id AS pipeline \gset
INSERT INTO tasks (workspace_id, pipeline_version_id, model_id, title, input, status)
VALUES (:lab, :pipeline, :model, 'Reading room', 'Check opening times', 'in_review')
RETURNING id AS task \gset
INSERT INTO task_steps (task_id, step_index, status) VALUES (:task, 0, 'done');
INSERT INTO works (task_id) VALUES (:task);
INSERT INTO work_revisions (task_id, revision, file_path) VALUES (:task, 1, 'fixture.md');
INSERT INTO work_sources (work_id, revision, title, kind, location, accessed_at)
VALUES (:task, 1, 'Library rules', 'file', 'rules.txt', now()) RETURNING id AS source \gset
INSERT INTO quotes (work_source_id, claim, quote)
VALUES (:source, 'Closing time is 18:00', 'The reading room closes at 18:00.'),
       (:source, 'Opening time is 09:00', 'Doors open at 09:00.');

\echo '2b. Private by default. A task may only use its own workspace resources.'
INSERT INTO library_items (owner_id, kind, name, version, content)
VALUES (:person, 'skill', 'Plain writing', 1, 'Use short sentences.');
SELECT count(*) AS automatic_publications FROM community_releases;
INSERT INTO workspace_resources (workspace_id, name, kind, content)
SELECT :lab, name, kind, content FROM library_items WHERE owner_id = :person
RETURNING id AS resource \gset
INSERT INTO task_resources VALUES (:lab, :task, :resource);
DO $$
DECLARE other_lab bigint;
BEGIN
  INSERT INTO workspaces(name) VALUES ('Second lab') RETURNING id INTO other_lab;
  BEGIN
    INSERT INTO workspace_resources(workspace_id, name, kind, content)
    VALUES (other_lab, 'Other', 'context', 'Private text');
    INSERT INTO task_resources (workspace_id, task_id, resource_id)
    SELECT t.workspace_id, t.id, r.id FROM tasks t CROSS JOIN workspace_resources r
    WHERE r.workspace_id = other_lab;
    RAISE EXCEPTION 'Cross-workspace resource allowed';
  EXCEPTION WHEN foreign_key_violation THEN
    RAISE NOTICE 'PASS % cross-workspace attachment rejected', SQLSTATE;
  END;
  DELETE FROM workspaces WHERE id=other_lab;
END $$;

\echo '2c. A star belongs to a package, even after a new release.'
INSERT INTO community_packages (author_id, kind, name, title)
VALUES (:person, 'skill', 'Writing', 'Plain writing') RETURNING id AS pkg \gset
INSERT INTO community_releases (package_id, version, content)
VALUES (:pkg, 1, 'Use short sentences.');
INSERT INTO package_stars (package_id, user_id) VALUES (:pkg, :person);
INSERT INTO package_stars (package_id, user_id) VALUES (:pkg, :person) ON CONFLICT DO NOTHING;
INSERT INTO community_releases (package_id, version, content)
VALUES (:pkg, 2, 'Use short sentences and define each term.');
SELECT p.title, u.username, v.latest, s.stars
FROM community_packages p JOIN users u ON u.id = p.author_id
JOIN (SELECT package_id, max(version) AS latest FROM community_releases GROUP BY package_id) v
  ON v.package_id = p.id
LEFT JOIN (SELECT package_id, count(*) AS stars FROM package_stars GROUP BY package_id) s
  ON s.package_id = p.id;

\echo '3. Trace claims through five tables'
SELECT t.title, v.revision, s.location, q.claim, q.quote
FROM tasks t JOIN works w ON w.task_id = t.id
JOIN work_revisions v ON v.task_id = w.task_id
JOIN work_sources s ON s.work_id = v.task_id AND s.revision = v.revision
JOIN quotes q ON q.work_source_id = s.id
ORDER BY q.id;

\echo '4. A failed call has no response. A retry succeeds.'
INSERT INTO llm_calls (task_id, step_index, model_id, status, params, started_at, finished_at)
VALUES (:task, 0, :model, 'failed', '{"max_tokens": 128}', now() - interval '1 second', now());
INSERT INTO llm_calls (task_id, step_index, model_id, status, attempt, params, started_at, finished_at)
VALUES (:task, 0, :model, 'done', 2, '{"max_tokens": 128}', now() - interval '2 seconds', now())
RETURNING id AS call \gset
INSERT INTO llm_responses (call_id, input_tokens, output_tokens, valid_json, finish_reason)
VALUES (:call, 80, 60, true, 'stop');
SELECT model_name, calls, failed_calls, avg_output_tokens, output_per_second
FROM llm_step_budgets;
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM llm_step_budgets WHERE calls=2 AND failed_calls=1
                 AND avg_output_tokens=60 AND output_per_second=30) THEN
    RAISE EXCEPTION 'Unexpected budget report';
  END IF;
END $$;

\echo '5. Catch expected errors in subtransactions. Fail on unexpected success.'
DO $$
BEGIN
  BEGIN
    INSERT INTO memberships SELECT * FROM memberships LIMIT 1;
    RAISE EXCEPTION 'Duplicate role allowed';
  EXCEPTION WHEN unique_violation THEN RAISE NOTICE 'PASS % duplicate role', SQLSTATE;
  END;
  BEGIN
    INSERT INTO task_reviews (task_id, result) SELECT id, 'rejected' FROM tasks;
    RAISE EXCEPTION 'Rejection without comment allowed';
  EXCEPTION WHEN check_violation THEN RAISE NOTICE 'PASS % rejection needs comment', SQLSTATE;
  END;
  BEGIN
    INSERT INTO llm_calls (task_id, step_index, model_id) SELECT id, 42, model_id FROM tasks;
    RAISE EXCEPTION 'Missing step allowed';
  EXCEPTION WHEN foreign_key_violation THEN RAISE NOTICE 'PASS % missing composite key', SQLSTATE;
  END;
  BEGIN
    DELETE FROM workspaces;
    RAISE EXCEPTION 'Nonempty workspace deleted';
  EXCEPTION WHEN foreign_key_violation THEN RAISE NOTICE 'PASS % RESTRICT', SQLSTATE;
  END;
  BEGIN
    UPDATE workspaces SET visibility = 'private';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'workspace % is public and cannot become private' THEN RAISE; END IF;
    RAISE NOTICE 'PASS % public workspace trigger', SQLSTATE;
  END;
  IF EXISTS (SELECT FROM workspaces WHERE visibility <> 'public') THEN
    RAISE EXCEPTION 'Public workspace became private';
  END IF;
END $$;

\echo '6. Deletion, outbox and savepoint'
SAVEPOINT before_delete;
DELETE FROM users WHERE id = :person;
SELECT owner_id IS NULL AS owner_cleared, (SELECT count(*) FROM memberships) AS roles_left
FROM workspaces;
DELETE FROM tasks WHERE id = :task;
SELECT (SELECT count(*) FROM quotes) AS quotes_left,
       (SELECT count(*) FROM log_deletions) AS pending_log_deletions;
DO $$
BEGIN
  IF EXISTS (SELECT FROM quotes) OR EXISTS (SELECT FROM memberships)
     OR (SELECT count(*) FROM workspaces WHERE owner_id IS NULL) <> 1
     OR (SELECT count(*) FROM log_deletions) <> 2 THEN
    RAISE EXCEPTION 'Delete rules or outbox failed';
  END IF;
END $$;
ROLLBACK TO before_delete;
SELECT (SELECT count(*) FROM quotes) AS restored_quotes,
       (SELECT count(*) FROM log_deletions) AS pending_log_deletions;

\echo '7. A partial index on the small active part of the queue'
INSERT INTO tasks (workspace_id, pipeline_version_id, model_id, title, input, status)
SELECT :lab, :pipeline, :model, 'Benchmark ' || i, 'synthetic',
       CASE WHEN i <= 5 THEN 'queued' ELSE 'cancelled' END::task_status
FROM generate_series(1, 10000) AS i;
ANALYZE tasks;
\echo 'Planner with normal settings'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF)
SELECT id FROM tasks WHERE status = 'queued'
ORDER BY created_at, id LIMIT 1 FOR UPDATE SKIP LOCKED;
\echo 'Comparison only: disable index paths in this transaction'
SET LOCAL enable_indexscan = off;
SET LOCAL enable_bitmapscan = off;
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF)
SELECT id FROM tasks WHERE status = 'queued'
ORDER BY created_at, id LIMIT 1 FOR UPDATE SKIP LOCKED;
ROLLBACK;
SELECT count(*) AS remaining_tasks FROM tasks;
