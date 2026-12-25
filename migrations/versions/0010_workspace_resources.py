"""Workspace resources and explicit task attachments."""

from alembic import op

revision = "0010"
down_revision = "0009"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
ALTER TABLE tasks ADD UNIQUE (workspace_id, id);

CREATE TABLE workspace_resources (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    workspace_id bigint NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    kind text NOT NULL CHECK (kind IN ('skill', 'context', 'mcp_search', 'mcp_context')),
    name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 100),
    content text NOT NULL CHECK (length(btrim(content)) BETWEEN 1 AND 8000),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (workspace_id, id),
    UNIQUE (workspace_id, name)
);

CREATE TABLE task_resources (
    workspace_id bigint NOT NULL,
    task_id bigint NOT NULL,
    resource_id bigint NOT NULL,
    PRIMARY KEY (task_id, resource_id),
    FOREIGN KEY (workspace_id, task_id) REFERENCES tasks (workspace_id, id) ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, resource_id)
        REFERENCES workspace_resources (workspace_id, id) ON DELETE RESTRICT
);

CREATE INDEX task_resources_resource_id_idx ON task_resources (resource_id);
""")


def downgrade() -> None:
    op.drop_table("task_resources")
    op.drop_table("workspace_resources")
    op.drop_constraint("tasks_workspace_id_id_key", "tasks", type_="unique")
