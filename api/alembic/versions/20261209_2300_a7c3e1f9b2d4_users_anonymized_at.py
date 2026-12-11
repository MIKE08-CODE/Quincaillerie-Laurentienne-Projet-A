"""Ajouter users.anonymized_at : date de l'anonymisation du compte (A-PRV-03, Loi 25)."""

import sqlalchemy as sa
from alembic import op

revision: str = "a7c3e1f9b2d4"
down_revision: str | None = "e546af193527"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("users", sa.Column("anonymized_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("users", "anonymized_at")
