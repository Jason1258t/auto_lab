"""Connect a saved publication to a new lab before the first task exists."""

from alembic import op

revision = "0022"
down_revision = "0021"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        CREATE TABLE publication_forks (
            workspace_id bigint PRIMARY KEY REFERENCES workspaces (id) ON DELETE CASCADE,
            publication_id bigint NOT NULL REFERENCES publications (id) ON DELETE CASCADE
        );
        CREATE INDEX publication_forks_publication_id_idx ON publication_forks (publication_id);
    """)


def downgrade() -> None:
    op.execute("DROP TABLE publication_forks")
