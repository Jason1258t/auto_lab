"""Private model providers and explicit workspace grants."""

from alembic import op

revision = "0015"
down_revision = "0014"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        CREATE TABLE account_gateways (
            provider_id smallint PRIMARY KEY REFERENCES model_providers ON DELETE CASCADE,
            owner_id bigint REFERENCES users ON DELETE SET NULL,
            name text NOT NULL,
            UNIQUE (owner_id, name)
        );
        CREATE TABLE workspace_gateways (
            workspace_id bigint REFERENCES workspaces ON DELETE CASCADE,
            provider_id smallint REFERENCES account_gateways ON DELETE CASCADE,
            PRIMARY KEY (workspace_id, provider_id)
        );
        CREATE INDEX workspace_gateways_provider_id_idx ON workspace_gateways (provider_id);
    """)


def downgrade() -> None:
    # Dropping the ownership marker would make private models public.
    op.execute("""
        DO $$ BEGIN
          IF EXISTS (SELECT FROM account_gateways) THEN
            RAISE EXCEPTION 'Cannot remove access controls for personal gateways';
          END IF;
        END $$;
        DROP TABLE workspace_gateways;
        DROP TABLE account_gateways;
    """)
