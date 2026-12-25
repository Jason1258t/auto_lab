"""Keep package identity and stars across releases."""

from alembic import op

revision = "0012"
down_revision = "0011"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
CREATE TABLE community_packages (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    author_id bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    kind text NOT NULL CHECK (kind IN ('skill', 'context', 'pipeline', 'mcp_search', 'mcp_context')),
    name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 100),
    title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 100),
    description text NOT NULL DEFAULT '' CHECK (length(description) <= 1000),
    UNIQUE (author_id, kind, name)
);

CREATE TABLE package_stars (
    package_id bigint NOT NULL REFERENCES community_packages (id) ON DELETE CASCADE,
    user_id bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (package_id, user_id)
);
CREATE INDEX package_stars_user_id_idx ON package_stars (user_id);

INSERT INTO community_packages (author_id, kind, name, title)
SELECT DISTINCT author_id, kind, name, name FROM community_releases;

ALTER TABLE community_releases ADD COLUMN package_id bigint;
UPDATE community_releases r SET package_id = p.id FROM community_packages p
WHERE (r.author_id, r.kind, r.name) = (p.author_id, p.kind, p.name);
ALTER TABLE community_releases
    ALTER COLUMN package_id SET NOT NULL,
    ADD FOREIGN KEY (package_id) REFERENCES community_packages (id) ON DELETE CASCADE,
    ADD UNIQUE (package_id, version),
    DROP COLUMN author_id, DROP COLUMN kind, DROP COLUMN name;
""")


def downgrade() -> None:
    # Release content survives. 0011 cannot store stars or display metadata.
    op.execute("""
ALTER TABLE community_releases ADD COLUMN author_id bigint, ADD COLUMN kind text,
    ADD COLUMN name text;
UPDATE community_releases r SET author_id = p.author_id, kind = p.kind, name = p.name
FROM community_packages p WHERE p.id = r.package_id;
ALTER TABLE community_releases
    ALTER COLUMN author_id SET NOT NULL, ALTER COLUMN kind SET NOT NULL,
    ALTER COLUMN name SET NOT NULL,
    ADD FOREIGN KEY (author_id) REFERENCES users (id) ON DELETE CASCADE,
    ADD CONSTRAINT community_releases_kind_check
        CHECK (kind IN ('skill', 'context', 'pipeline', 'mcp_search', 'mcp_context')),
    ADD CONSTRAINT community_releases_name_check CHECK (length(btrim(name)) BETWEEN 1 AND 100),
    ADD UNIQUE (author_id, kind, name, version),
    DROP COLUMN package_id;
DROP TABLE package_stars;
DROP TABLE community_packages;
""")
