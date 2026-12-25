"""Seed the refactor pipeline. The worker syncs its versions."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0013"
down_revision: str | Sequence[str] | None = "0012"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

NAME = "refactor"
DESCRIPTION = "Refactor one Python file with static checks and independent review"


def upgrade() -> None:
    """Upgrade schema."""
    pipelines = sa.table("pipelines", sa.column("name", sa.Text), sa.column("description", sa.Text))
    op.bulk_insert(pipelines, [{"name": NAME, "description": DESCRIPTION}])


def downgrade() -> None:
    """Downgrade schema."""
    # Fails (RESTRICT) if versions of this pipeline exist: that is wanted,
    # tasks may use them.
    op.execute(f"DELETE FROM pipelines WHERE name = '{NAME}'")
