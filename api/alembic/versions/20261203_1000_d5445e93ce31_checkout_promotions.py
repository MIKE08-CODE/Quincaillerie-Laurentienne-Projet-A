"""Ajouter les promotions automatiques au calcul du checkout."""

import sqlalchemy as sa
from alembic import op

revision: str = "d5445e93ce31"
down_revision: str | None = "2da3ebf291a1"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "promotions",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("product_id", sa.Uuid(), sa.ForeignKey("products.id", ondelete="CASCADE")),
        sa.Column("category_id", sa.Uuid(), sa.ForeignKey("categories.id", ondelete="CASCADE")),
        sa.Column("percent_bps", sa.Integer()),
        sa.Column("discount_cents", sa.BigInteger()),
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ends_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "(product_id IS NULL) <> (category_id IS NULL)", name="ck_promotions_promotion_target"
        ),
        sa.CheckConstraint(
            "(percent_bps IS NOT NULL AND percent_bps BETWEEN 1 AND 10000 AND discount_cents IS NULL)"
            " OR (percent_bps IS NULL AND discount_cents IS NOT NULL AND discount_cents > 0)",
            name="ck_promotions_promotion_discount",
        ),
        sa.CheckConstraint("ends_at > starts_at", name="ck_promotions_promotion_period"),
    )
    op.create_index("ix_promotions_product_id", "promotions", ["product_id"])
    op.create_index("ix_promotions_category_id", "promotions", ["category_id"])


def downgrade() -> None:
    op.drop_table("promotions")
