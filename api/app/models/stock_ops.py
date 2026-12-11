"""Opérations de stock du personnel au-delà de la réception (L3).

- `StockAdjustment` : ajustement avec motif (A-INV-03). Au-delà du seuil, il attend l'approbation du
  gérant et ne touche le stock qu'une fois approuvé.
- `StockTransfer` : transfert entre magasins (A-INV-07), demandé par le magasin destinataire et
  confirmé par le magasin d'origine.
- `OrderReturn` / `OrderReturnLine` : retour d'articles d'une commande cueillie (A-INV-06).

Le stock lui-même ne change QUE par des mouvements du grand livre (`StockMovement`) : ces tables
gardent la demande, la décision et leurs auteurs.
"""

import enum
import uuid
from datetime import datetime

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    Enum,
    ForeignKey,
    Integer,
    String,
    Text,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


def _enum(enum_cls: type[enum.Enum], name: str) -> Enum:
    return Enum(
        enum_cls,
        name=name,
        native_enum=False,
        create_constraint=True,
        length=20,
        values_callable=lambda e: [x.value for x in e],
    )


class AdjustmentReason(enum.StrEnum):
    LOSS = "loss"  # perte, vol
    DAMAGE = "damage"  # bris
    COUNT_CORRECTION = "count_correction"  # correction d'inventaire
    OTHER = "other"


class OperationStatus(enum.StrEnum):
    PENDING = "pending"  # en attente de décision
    APPLIED = "applied"  # appliqué au stock
    REJECTED = "rejected"
    CANCELLED = "cancelled"


class StockAdjustment(Base):
    __tablename__ = "stock_adjustments"
    __table_args__ = (CheckConstraint("quantity <> 0", name="adjustment_quantity_non_zero"),)

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    store_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("stores.id", ondelete="RESTRICT"), index=True)
    product_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("products.id", ondelete="RESTRICT"))
    quantity: Mapped[int] = mapped_column(Integer)  # signée : négative pour une perte
    reason: Mapped[AdjustmentReason] = mapped_column(_enum(AdjustmentReason, "adjustment_reason"))
    note: Mapped[str] = mapped_column(Text)
    status: Mapped[OperationStatus] = mapped_column(_enum(OperationStatus, "adjustment_status"), index=True)
    requested_by: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    decided_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class StockTransfer(Base):
    __tablename__ = "stock_transfers"
    __table_args__ = (
        CheckConstraint("quantity > 0", name="transfer_quantity_positive"),
        CheckConstraint("from_store_id <> to_store_id", name="transfer_distinct_stores"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    from_store_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("stores.id", ondelete="RESTRICT"), index=True)
    to_store_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("stores.id", ondelete="RESTRICT"), index=True)
    product_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("products.id", ondelete="RESTRICT"))
    quantity: Mapped[int] = mapped_column(Integer)
    note: Mapped[str | None] = mapped_column(Text)
    status: Mapped[OperationStatus] = mapped_column(_enum(OperationStatus, "transfer_status"), index=True)
    requested_by: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    decided_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class OrderReturn(Base):
    __tablename__ = "order_returns"
    __table_args__ = (CheckConstraint("refund_cents >= 0", name="return_refund_non_negative"),)

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    order_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("orders.id", ondelete="RESTRICT"), index=True)
    store_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("stores.id", ondelete="RESTRICT"), index=True)
    reason: Mapped[str] = mapped_column(Text)
    refund_cents: Mapped[int] = mapped_column(BigInteger)
    stripe_refund_id: Mapped[str | None] = mapped_column(String(255))
    actor_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class OrderReturnLine(Base):
    __tablename__ = "order_return_lines"
    __table_args__ = (CheckConstraint("quantity > 0", name="return_line_quantity_positive"),)

    return_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("order_returns.id", ondelete="CASCADE"), primary_key=True
    )
    product_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("products.id", ondelete="RESTRICT"), primary_key=True
    )
    quantity: Mapped[int] = mapped_column(Integer)
    resellable: Mapped[bool] = mapped_column(Boolean)
    refund_cents: Mapped[int] = mapped_column(BigInteger)
