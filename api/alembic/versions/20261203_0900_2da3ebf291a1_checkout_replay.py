"""Conserver la tentative de paiement et son instantane de panier."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision: str = "2da3ebf291a1"
down_revision: str | None = "e2c9a4b7d3f1"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("orders", sa.Column("checkout_key", sa.String(36), nullable=True))
    op.add_column("orders", sa.Column("checkout_cart", JSONB, nullable=True))
    op.create_unique_constraint("uq_orders_user_id_checkout_key", "orders", ["user_id", "checkout_key"])


def downgrade() -> None:
    op.drop_constraint("uq_orders_user_id_checkout_key", "orders", type_="unique")
    op.drop_column("orders", "checkout_cart")
    op.drop_column("orders", "checkout_key")
