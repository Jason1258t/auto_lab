"""Owner-managed container deployments. Resources keep their immutable task bindings."""

from alembic import op

revision = "0017"
down_revision = "0016"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        CREATE TABLE workspace_containers (
            resource_id bigint PRIMARY KEY REFERENCES workspace_resources ON DELETE CASCADE,
            owner_id bigint REFERENCES users ON DELETE SET NULL,
            image_id text NOT NULL CHECK (image_id ~ '^sha256:[0-9a-f]{64}$'),
            source text CHECK (length(source) BETWEEN 1 AND 65536),
            enabled boolean NOT NULL DEFAULT false,
            generation bigint NOT NULL DEFAULT 0 CHECK (generation >= 0)
        );
    """)


def downgrade() -> None:
    op.execute("""
        DO $$ BEGIN
          IF EXISTS (SELECT FROM workspace_containers) THEN
            RAISE EXCEPTION 'Remove workspace containers before downgrade';
          END IF;
        END $$;
        DROP TABLE workspace_containers;
    """)
