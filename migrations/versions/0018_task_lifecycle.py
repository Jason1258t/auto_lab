"""Preserve result revisions and track interrupted runs and file cleanup."""

from alembic import op

revision = "0018"
down_revision = "0017"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        DO $$ BEGIN
            IF EXISTS (SELECT FROM tasks t JOIN workspaces w ON w.id=t.workspace_id
                WHERE w.archived_at IS NOT NULL AND t.status IN ('queued','running')) THEN
                RAISE EXCEPTION 'Cancel or drain active tasks in archives before upgrading';
            END IF;
        END $$;
        UPDATE task_steps s SET status='pending' FROM tasks t
            WHERE t.id=s.task_id AND t.status='cancelled' AND s.status='running';
        UPDATE llm_calls c SET status='cancelled', finished_at=now() FROM tasks t
            WHERE t.id=c.task_id AND t.status='cancelled' AND c.status IN ('queued','running');
        CREATE TABLE work_revisions (
            task_id bigint REFERENCES works(task_id) ON DELETE CASCADE,
            revision integer CHECK (revision > 0),
            summary text,
            file_path text NOT NULL,
            updated_at timestamptz NOT NULL DEFAULT now(),
            PRIMARY KEY (task_id, revision)
        );
        INSERT INTO work_revisions
            SELECT task_id, 1, summary, file_path, updated_at FROM works;
        ALTER TABLE works DROP COLUMN summary, DROP COLUMN file_path, DROP COLUMN updated_at;
        ALTER TABLE work_sources
            DROP CONSTRAINT work_sources_work_id_fkey,
            DROP CONSTRAINT work_sources_work_id_location_key,
            ADD COLUMN revision integer NOT NULL DEFAULT 1,
            ADD FOREIGN KEY (work_id, revision)
                REFERENCES work_revisions(task_id, revision) ON DELETE CASCADE,
            ADD UNIQUE (work_id, revision, location);
        ALTER TABLE work_sources ALTER COLUMN revision DROP DEFAULT;
        ALTER TABLE task_reviews ADD COLUMN revision integer,
            ADD FOREIGN KEY (task_id, revision) REFERENCES work_revisions(task_id, revision),
            ADD UNIQUE (task_id, revision);
        -- A previous rejection may refer to a file that has already been replaced.
        UPDATE task_reviews r SET revision = 1 FROM works w
            WHERE r.task_id = w.task_id AND r.result = 'accepted';

        ALTER TABLE tasks
            ADD COLUMN interruptions integer NOT NULL DEFAULT 0 CHECK (interruptions >= 0),
            ADD COLUMN failure_code text CHECK (failure_code IN
                ('pipeline','preparation','plugin_input','plugin_failed','tool_busy',
                 'step','assembly','internal','interrupted','worker_timeout','frame_limit')),
            ADD COLUMN failure_resource_id bigint REFERENCES workspace_resources(id) ON DELETE SET NULL;

        CREATE TABLE task_file_deletions (
            task_id bigint PRIMARY KEY,
            include_work boolean NOT NULL,
            created_at timestamptz NOT NULL DEFAULT now()
        );
        CREATE FUNCTION schedule_task_cleanup() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            INSERT INTO task_file_deletions(task_id, include_work)
            VALUES (OLD.id, TG_OP = 'DELETE')
            ON CONFLICT (task_id) DO UPDATE SET include_work =
                task_file_deletions.include_work OR EXCLUDED.include_work;
            RETURN NULL;
        END $$;
        CREATE TRIGGER task_deleted_cleanup AFTER DELETE ON tasks
            FOR EACH ROW EXECUTE FUNCTION schedule_task_cleanup();
        CREATE TRIGGER task_finished_cleanup AFTER UPDATE OF status ON tasks
            FOR EACH ROW WHEN (NEW.status IN ('done','cancelled') AND NEW.status <> OLD.status)
            EXECUTE FUNCTION schedule_task_cleanup();
        INSERT INTO task_file_deletions (task_id, include_work)
            SELECT id, false FROM tasks WHERE status IN ('done','cancelled');
        DELETE FROM workspace_gateways g USING workspaces w
            WHERE w.id = g.workspace_id AND w.visibility = 'public' AND w.owner_id IS NULL;
        UPDATE tasks t SET reviewer_id = NULL FROM workspaces w
            WHERE w.id = t.workspace_id AND t.status::text NOT IN ('done','cancelled','failed')
              AND t.reviewer_id IS NOT NULL AND t.reviewer_id IS DISTINCT FROM w.owner_id
              AND NOT EXISTS (SELECT 1 FROM memberships m
                  WHERE m.workspace_id = w.id AND m.user_id = t.reviewer_id);
    """)


def downgrade() -> None:
    op.execute("""
        DO $$ BEGIN
            IF EXISTS (SELECT FROM work_revisions WHERE revision > 1)
               OR EXISTS (SELECT FROM task_file_deletions WHERE include_work) THEN
                RAISE EXCEPTION 'Cannot discard revisions or pending work deletions';
            END IF;
        END $$;
        DROP TRIGGER task_deleted_cleanup ON tasks;
        DROP TRIGGER task_finished_cleanup ON tasks;
        DROP FUNCTION schedule_task_cleanup();
        DROP TABLE task_file_deletions;
        ALTER TABLE tasks DROP COLUMN failure_resource_id, DROP COLUMN failure_code,
            DROP COLUMN interruptions;
        ALTER TABLE task_reviews DROP COLUMN revision;
        ALTER TABLE work_sources DROP COLUMN revision,
            ADD FOREIGN KEY (work_id) REFERENCES works(task_id) ON DELETE CASCADE,
            ADD UNIQUE (work_id, location);
        ALTER TABLE works ADD COLUMN summary text, ADD COLUMN file_path text,
            ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
        UPDATE works w SET summary = r.summary, file_path = r.file_path, updated_at = r.updated_at
            FROM work_revisions r WHERE w.task_id = r.task_id;
        ALTER TABLE works ALTER COLUMN file_path SET NOT NULL;
        DROP TABLE work_revisions;
    """)
