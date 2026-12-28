"""Private forks and attribution for new research drafts."""

from alembic import op

revision = "0021"
down_revision = "0020"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        ALTER TABLE workspaces ADD COLUMN forked_from_id bigint
            REFERENCES workspaces (id) ON DELETE SET NULL;
        CREATE INDEX workspaces_forked_from_id_idx ON workspaces (forked_from_id);
        ALTER TABLE workspace_files ADD COLUMN fork_snapshot boolean NOT NULL DEFAULT false;
        CREATE UNIQUE INDEX workspace_files_snapshot_idx ON workspace_files (workspace_id)
            WHERE fork_snapshot;
        ALTER TABLE task_resources ADD COLUMN shared boolean NOT NULL DEFAULT false;
        ALTER TABLE works ADD COLUMN input_shared boolean NOT NULL DEFAULT false;
        CREATE TABLE task_origins (
            task_id bigint PRIMARY KEY REFERENCES tasks (id) ON DELETE CASCADE,
            source_task_id bigint REFERENCES works (task_id) ON DELETE SET NULL,
            publication_id bigint REFERENCES publications (id) ON DELETE SET NULL,
            revision integer CHECK (revision > 0),
            sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
            CHECK (num_nonnulls(source_task_id, publication_id) <= 1)
        );
        CREATE INDEX task_origins_source_task_id_idx ON task_origins (source_task_id);
        CREATE INDEX task_origins_publication_id_idx ON task_origins (publication_id);
    """)


def downgrade() -> None:
    op.execute("""
        DROP TABLE task_origins;
        ALTER TABLE task_resources DROP COLUMN shared;
        ALTER TABLE works DROP COLUMN input_shared;
        ALTER TABLE workspace_files DROP COLUMN fork_snapshot;
        ALTER TABLE workspaces DROP COLUMN forked_from_id;
    """)
