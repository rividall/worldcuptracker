"""league-phase support: matches.matchday + wider group_name columns

Champions League (2024+) has a single 36-team "League phase" table instead of
lettered groups. football-data labels it "League phase", which overflowed the
original String(2) group_name columns and crashed the sync. Widen them, and
store the matchday so league fixtures can be browsed matchday by matchday.

Revision ID: 0003
Revises: 0002
Create Date: 2026-12-10

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "0003"
down_revision: Union[str, None] = "0002"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_GROUP_TABLES = ("teams", "matches", "group_standings")


def upgrade() -> None:
    op.add_column("matches", sa.Column("matchday", sa.Integer(), nullable=True))
    for table in _GROUP_TABLES:
        op.alter_column(
            table,
            "group_name",
            type_=sa.String(length=30),
            existing_type=sa.String(length=2),
            existing_nullable=table != "group_standings",
        )


def downgrade() -> None:
    for table in _GROUP_TABLES:
        op.alter_column(
            table,
            "group_name",
            type_=sa.String(length=2),
            existing_type=sa.String(length=30),
            existing_nullable=table != "group_standings",
        )
    op.drop_column("matches", "matchday")
