"""Show queue age and observed remote tool responses."""

from alembic import op

revision = "0019"
down_revision = "0018"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        ALTER TABLE tasks ADD COLUMN queued_at timestamptz;
        ALTER TABLE workspace_mcp_servers
            ADD COLUMN last_attempt_at timestamptz,
            ADD COLUMN last_response_at timestamptz;
    """)


def downgrade() -> None:
    op.execute("""
        ALTER TABLE workspace_mcp_servers DROP COLUMN last_attempt_at, DROP COLUMN last_response_at;
        ALTER TABLE tasks DROP COLUMN queued_at;
    """)
