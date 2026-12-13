"""Promotions automatiques appliquées au prix serveur au moment du checkout."""

import uuid
from datetime import datetime

from sqlalchemy import BigInteger, Boolean, CheckConstraint, DateTime, ForeignKey, Integer, String, func, true
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class Promotion(Base):
    __tablename__ = "promotions"
    __table_args__ = (
        CheckConstraint("(product_id IS NULL) <> (category_id IS NULL)", name="promotion_target"),
        CheckConstraint(
            "(percent_bps IS NOT NULL AND percent_bps BETWEEN 1 AND 10000 AND discount_cents IS NULL)"
            " OR (percent_bps IS NULL AND discount_cents IS NOT NULL AND discount_cents > 0)",
            name="promotion_discount",
        ),
        CheckConstraint("ends_at > starts_at", name="promotion_period"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    product_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("products.id", ondelete="CASCADE"), index=True
    )
    category_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("categories.id", ondelete="CASCADE"), index=True
    )
    percent_bps: Mapped[int | None] = mapped_column(Integer)
    discount_cents: Mapped[int | None] = mapped_column(BigInteger)
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class PromoCode(Base):
    """Code promotionnel saisi au paiement (A-ORD-10) : remise sur la commande, usages limités."""

    __tablename__ = "promo_codes"
    __table_args__ = (
        CheckConstraint(
            "(percent_bps IS NOT NULL AND percent_bps BETWEEN 1 AND 10000 AND discount_cents IS NULL)"
            " OR (percent_bps IS NULL AND discount_cents IS NOT NULL AND discount_cents > 0)",
            name="promo_code_discount",
        ),
        CheckConstraint("ends_at > starts_at", name="promo_code_period"),
        CheckConstraint("max_uses IS NULL OR max_uses >= 1", name="promo_code_max_uses"),
        CheckConstraint(
            "used_count >= 0 AND (max_uses IS NULL OR used_count <= max_uses)", name="promo_code_usage"
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    code: Mapped[str] = mapped_column(String(30), unique=True)  # majuscules
    percent_bps: Mapped[int | None] = mapped_column(Integer)
    discount_cents: Mapped[int | None] = mapped_column(BigInteger)
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    max_uses: Mapped[int | None] = mapped_column(Integer)
    used_count: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, server_default=true())
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class PromoCodeRedemption(Base):
    """Usage d'un code par une commande : libéré si la commande expire ou est abandonnée avant paiement."""

    __tablename__ = "promo_code_redemptions"

    order_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("orders.id", ondelete="CASCADE"), primary_key=True)
    promo_code_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("promo_codes.id", ondelete="RESTRICT"), index=True
    )
    discount_cents: Mapped[int] = mapped_column(BigInteger)
