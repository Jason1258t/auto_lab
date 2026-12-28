"""Reader ratings and optional links to the release a copy came from."""

from alembic import op

revision = "0020"
down_revision = "0019"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""

        ALTER TABLE library_items DROP CONSTRAINT library_items_kind_check,
            ADD CHECK (kind IN ('skill', 'context', 'pipeline', 'mcp_search', 'mcp_context', 'agent'));
        ALTER TABLE community_packages DROP CONSTRAINT community_packages_kind_check,
            ADD CHECK (kind IN ('skill', 'context', 'pipeline', 'mcp_search', 'mcp_context', 'agent'));
        CREATE TABLE publication_ratings (
            publication_id bigint NOT NULL REFERENCES publications (id) ON DELETE CASCADE,
            user_id bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
            score smallint NOT NULL CHECK (score BETWEEN 1 AND 5),
            PRIMARY KEY (publication_id, user_id)
        );
        CREATE INDEX publication_ratings_user_id_idx ON publication_ratings (user_id);
        ALTER TABLE library_items ADD COLUMN source_release_id bigint
            REFERENCES community_releases (id) ON DELETE SET NULL;
        ALTER TABLE community_releases ADD COLUMN source_release_id bigint
            REFERENCES community_releases (id) ON DELETE SET NULL;
        CREATE INDEX library_items_source_release_id_idx ON library_items (source_release_id);
        CREATE INDEX community_releases_source_release_id_idx ON community_releases (source_release_id);
    """)


def downgrade() -> None:
    op.execute("""
        ALTER TABLE community_releases DROP COLUMN source_release_id;
        ALTER TABLE library_items DROP COLUMN source_release_id;
        DROP TABLE publication_ratings;
        ALTER TABLE library_items DROP CONSTRAINT library_items_kind_check,
            ADD CHECK (kind IN ('skill', 'context', 'pipeline', 'mcp_search', 'mcp_context'));
        ALTER TABLE community_packages DROP CONSTRAINT community_packages_kind_check,
            ADD CHECK (kind IN ('skill', 'context', 'pipeline', 'mcp_search', 'mcp_context'));
    """)
