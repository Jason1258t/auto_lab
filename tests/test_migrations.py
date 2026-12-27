"""The migrations and the ORM models must describe the same schema.

Runs against TEST_DATABASE_URL (the autolab_test database from
compose.yaml). Fixtures `test_url` and `alembic_config`: tests/conftest.py.
The first test drops everything in that database.
"""

from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.migration import MigrationContext
from sqlalchemy import create_engine, text

from autolab.db.models import Base
from tests.conftest import reset_database


def schema_diff(url: str) -> list:
    engine = create_engine(url)
    with engine.connect() as conn:
        context = MigrationContext.configure(
            conn, opts={"compare_type": True, "compare_server_default": True}
        )
        diff = compare_metadata(context, Base.metadata)
    engine.dispose()
    return diff


def test_upgrade_matches_models(test_url: str, alembic_config: Config) -> None:
    reset_database(test_url)
    command.upgrade(alembic_config, "head")
    assert schema_diff(test_url) == []


def test_downgrade_and_upgrade_again(test_url: str, alembic_config: Config) -> None:
    command.upgrade(alembic_config, "head")
    command.downgrade(alembic_config, "base")
    command.upgrade(alembic_config, "head")
    assert schema_diff(test_url) == []


def test_seed_data(test_url: str, alembic_config: Config) -> None:
    command.upgrade(alembic_config, "head")
    engine = create_engine(test_url)
    with engine.connect() as conn:
        roles = conn.execute(text("SELECT name FROM roles ORDER BY name")).scalars().all()
    engine.dispose()
    assert roles == ["editor", "member", "reviewer"]


def test_package_backfill_and_rollback(test_url: str, alembic_config: Config) -> None:
    reset_database(test_url)
    engine = create_engine(test_url)
    try:
        command.upgrade(alembic_config, "0011")
        with engine.begin() as conn:
            conn.execute(
                text("""
                INSERT INTO users (username, email, display_name) VALUES
                ('alice', 'a@example.test', 'Alice'), ('bob', 'b@example.test', 'Bob')
            """)
            )
            conn.execute(
                text("""
                INSERT INTO community_releases (author_id, kind, name, version, content)
                VALUES (1, 'skill', 'Writing', 1, 'old'), (1, 'skill', 'Writing', 2, 'new'),
                       (2, 'skill', 'Writing', 1, 'other'), (1, 'context', 'Writing', 1, 'notes')
            """)
            )
            original = (
                conn.execute(text("SELECT * FROM community_releases ORDER BY id")).mappings().all()
            )
        command.upgrade(alembic_config, "head")
        with engine.connect() as conn:
            packages = (
                conn.execute(text("SELECT package_id FROM community_releases ORDER BY id"))
                .scalars()
                .all()
            )
            assert len(packages) == 4 and len(set(packages)) == 3 and packages[0] == packages[1]
        command.downgrade(alembic_config, "0011")
        with engine.connect() as conn:
            assert (
                conn.execute(text("SELECT * FROM community_releases ORDER BY id")).mappings().all()
                == original
            )
    finally:
        engine.dispose()
        reset_database(test_url)
        command.upgrade(alembic_config, "head")


def test_revision_backfill_and_single_revision_rollback(test_url, alembic_config):
    reset_database(test_url)
    engine = create_engine(test_url)
    try:
        command.upgrade(alembic_config, "0017")
        with engine.begin() as conn:
            conn.execute(
                text("""
                INSERT INTO workspaces(name) VALUES ('Lab');
                INSERT INTO models (provider_id,name,context_length) VALUES(1,'local',2048);
                INSERT INTO pipeline_versions
                    (pipeline_id,version_name,version_code,file_path,file_hash)
                    VALUES (1,'1.0.0',1,'fixture','hash');
                INSERT INTO tasks(workspace_id,pipeline_version_id,model_id,title,input,status)
                    VALUES (1,1,1,'Sample','Test','done');
                INSERT INTO works(task_id,file_path,summary) VALUES (1,'original.md','original');
                INSERT INTO work_sources(work_id,title,kind,location,accessed_at)
                    VALUES(1,'Reference','file','source',now());
                INSERT INTO quotes(work_source_id,claim,quote) VALUES (1,'Claim','Evidence');
                INSERT INTO task_reviews(task_id,result,comment)
                    VALUES (1,'rejected','change'),(1,'accepted',NULL);
            """)
            )
        command.upgrade(alembic_config, "head")
        with engine.connect() as conn:
            assert conn.execute(
                text("SELECT revision FROM task_reviews ORDER BY id")
            ).scalars().all() == [None, 1]
            assert conn.execute(
                text("""SELECT r.file_path,r.summary,q.quote FROM work_revisions r
                JOIN work_sources s ON s.work_id=r.task_id AND s.revision=r.revision
                JOIN quotes q ON q.work_source_id=s.id""")
            ).one() == ("original.md", "original", "Evidence")
        command.downgrade(alembic_config, "0017")
        with engine.connect() as conn:
            assert conn.execute(text("SELECT file_path,summary FROM works")).one() == (
                "original.md",
                "original",
            )
    finally:
        engine.dispose()
        reset_database(test_url)
        command.upgrade(alembic_config, "head")
