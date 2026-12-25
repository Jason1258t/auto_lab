"""Private items and explicit community snapshots."""

from alembic import op

revision = "0011"
down_revision = "0010"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
CREATE TABLE library_items (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    owner_id bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    kind text NOT NULL CHECK (kind IN ('skill', 'context', 'pipeline', 'mcp_search', 'mcp_context')),
    name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 100),
    version integer NOT NULL CHECK (version > 0),
    content text NOT NULL CHECK (length(content) BETWEEN 1 AND 100000),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (owner_id, kind, name, version)
);

CREATE TABLE community_releases (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    author_id bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    kind text NOT NULL CHECK (kind IN ('skill', 'context', 'pipeline', 'mcp_search', 'mcp_context')),
    name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 100),
    version integer NOT NULL CHECK (version > 0),
    content text NOT NULL CHECK (length(content) BETWEEN 1 AND 100000),
    published_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (author_id, kind, name, version)
);
""")


def downgrade() -> None:
    op.drop_table("community_releases")
    op.drop_table("library_items")
