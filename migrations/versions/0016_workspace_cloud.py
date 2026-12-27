"""Workspace MCP servers and declarative plugins."""

from alembic import op

revision = "0016"
down_revision = "0015"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        ALTER TABLE workspace_resources DROP CONSTRAINT workspace_resources_kind_check;
        ALTER TABLE workspace_resources ADD CONSTRAINT workspace_resources_kind_check
            CHECK (kind IN ('skill', 'context', 'mcp_search', 'mcp_context', 'plugin'));
        CREATE TABLE workspace_mcp_servers (
            resource_id bigint PRIMARY KEY REFERENCES workspace_resources ON DELETE RESTRICT,
            owner_id bigint REFERENCES users ON DELETE SET NULL,
            endpoint text NOT NULL CHECK (endpoint LIKE 'https://%'),
            tool text NOT NULL CHECK (length(tool) BETWEEN 1 AND 128),
            secret_id text UNIQUE
        );
    """)


def downgrade() -> None:
    op.execute("""
        DO $$ BEGIN
          IF EXISTS (SELECT FROM workspace_mcp_servers)
             OR EXISTS (SELECT FROM workspace_resources WHERE kind = 'plugin' OR content LIKE '@%' AND kind IN ('mcp_search', 'mcp_context')) THEN
            RAISE EXCEPTION 'Remove custom MCP resources and plugins before downgrade';
          END IF;
        END $$;
        DROP TABLE workspace_mcp_servers;
        ALTER TABLE workspace_resources DROP CONSTRAINT workspace_resources_kind_check;
        ALTER TABLE workspace_resources ADD CONSTRAINT workspace_resources_kind_check
            CHECK (kind IN ('skill', 'context', 'mcp_search', 'mcp_context'));
    """)
