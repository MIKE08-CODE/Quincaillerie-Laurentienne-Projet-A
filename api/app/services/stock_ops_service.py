"""Opérations de stock L3 du personnel (A-INV-03, A-INV-04, A-INV-06, A-INV-07).

Règles :
- Le stock ne change que par `inventory_service.record_movement` (grand livre, sous verrou de ligne) :
  le rapprochement d'A-INV-01 reste toujours cohérent.
- Ajustement (A-INV-03) : motif obligatoire. Au-delà de 20 unités ou de 500 $, l'ajustement d'un
  commis attend l'approbation d'un gérant; celui d'un gérant ou d'un administrateur s'applique tout de
  suite (il est lui-même l'approbateur).
- Transfert (A-INV-07) : demandé par le magasin destinataire, confirmé par le magasin d'origine. La
  confirmation écrit `transfer_out` et `transfer_in` dans la même transaction.
- Retour (A-INV-06) : commande cueillie dans ce magasin depuis 30 jours au plus; quantités limitées à
  ce qui a été acheté moins ce qui a déjà été retourné; remise en stock seulement si revendable;
  remboursement Stripe partiel au prorata (remise et taxes comprises).

Comme les autres services, celui-ci ignore FastAPI et HTTP (ENF-11).
"""

import csv
import io
import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import Conflict, Forbidden, NotFound, ValidationFailed
from app.models import (
    AdjustmentReason,
    Inventory,
    OperationStatus,
    Order,
    OrderItem,
    OrderReturn,
    OrderReturnLine,
    OrderStatus,
    OrderStatusHistory,
    Product,
    StockAdjustment,
    StockMovementType,
    StockTransfer,
    Store,
    User,
    UserRole,
)
from app.repositories import staff_inventory_repository as inventory_repo
from app.services import audit_service, inventory_service

ADJUSTMENT_UNIT_THRESHOLD = 20
ADJUSTMENT_VALUE_THRESHOLD_CENTS = 50_000  # 500 $
RETURN_WINDOW = timedelta(days=30)
REASON_LABELS = {
    AdjustmentReason.LOSS: "Perte",
    AdjustmentReason.DAMAGE: "Bris",
    AdjustmentReason.COUNT_CORRECTION: "Correction d'inventaire",
    AdjustmentReason.OTHER: "Autre",
}


def _now() -> datetime:
    return datetime.now(UTC)


def _require_store(db: Session, store_id: uuid.UUID) -> Store:
    store = db.get(Store, store_id)
    if store is None:
        raise NotFound("store_not_found", "Magasin introuvable.")
    return store


def _require_product(db: Session, product_id: uuid.UUID) -> Product:
    product = db.get(Product, product_id)
    if product is None:
        raise NotFound("product_not_found", "Produit introuvable.")
    return product


def _is_manager(user: User) -> bool:
    return user.role in (UserRole.MANAGER, UserRole.ADMIN)


def _ensure_store(user: User, store_id: uuid.UUID) -> None:
    if user.role == UserRole.ADMIN or store_id in user.store_ids:
        return
    raise Forbidden("store_access_denied", "Vous n'avez pas accès à ce magasin.")


# ---------------------------------------------------------------------------
# Ajustements (A-INV-03)
# ---------------------------------------------------------------------------
def requires_approval(quantity: int, price_cents: int) -> bool:
    return (
        abs(quantity) > ADJUSTMENT_UNIT_THRESHOLD
        or abs(quantity) * price_cents > ADJUSTMENT_VALUE_THRESHOLD_CENTS
    )


def _adjustment_out(adjustment: StockAdjustment, product: Product) -> dict:
    return {
        "id": adjustment.id,
        "store_id": adjustment.store_id,
        "product_id": adjustment.product_id,
        "sku": product.sku,
        "quantity": adjustment.quantity,
        "reason": adjustment.reason,
        "note": adjustment.note,
        "status": adjustment.status,
        "requires_approval": requires_approval(adjustment.quantity, product.price_cents),
        "requested_by": adjustment.requested_by,
        "decided_by": adjustment.decided_by,
        "decided_at": adjustment.decided_at,
        "created_at": adjustment.created_at,
    }


def _apply_adjustment(db: Session, adjustment: StockAdjustment, actor: User) -> None:
    if db.get(Inventory, (adjustment.product_id, adjustment.store_id)) is None:
        inventory_repo.create_missing_inventory_rows(db, adjustment.store_id, [adjustment.product_id])
    inventory_service.record_movement(
        db,
        product_id=adjustment.product_id,
        store_id=adjustment.store_id,
        type=StockMovementType.ADJUSTMENT,
        quantity=adjustment.quantity,
        reason=f"{REASON_LABELS[adjustment.reason]} : {adjustment.note.strip()}",
        actor_id=actor.id,
    )
    adjustment.status = OperationStatus.APPLIED
    adjustment.decided_by = actor.id
    adjustment.decided_at = _now()
    audit_service.record(
        db,
        actor,
        audit_service.STOCK_ADJUSTED,
        "inventory",
        adjustment.product_id,
        store_id=adjustment.store_id,
        quantity=adjustment.quantity,
        reason=adjustment.reason.value,
        adjustment_id=adjustment.id,
        requested_by=adjustment.requested_by,
    )


def create_adjustment(
    db: Session,
    user: User,
    *,
    store_id: uuid.UUID,
    product_id: uuid.UUID,
    quantity: int,
    reason: AdjustmentReason,
    note: str,
) -> dict:
    _require_store(db, store_id)
    product = _require_product(db, product_id)
    adjustment = StockAdjustment(
        store_id=store_id,
        product_id=product_id,
        quantity=quantity,
        reason=reason,
        note=note.strip(),
        status=OperationStatus.PENDING,
        requested_by=user.id,
    )
    try:
        db.add(adjustment)
        db.flush()
        if _is_manager(user) or not requires_approval(quantity, product.price_cents):
            _apply_adjustment(db, adjustment, user)
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(adjustment)
    return _adjustment_out(adjustment, product)


def list_adjustments(
    db: Session, store_id: uuid.UUID, *, status: OperationStatus | None, page: int, size: int
) -> dict:
    _require_store(db, store_id)
    stmt = (
        select(StockAdjustment, Product)
        .join(Product, Product.id == StockAdjustment.product_id)
        .where(StockAdjustment.store_id == store_id)
    )
    if status is not None:
        stmt = stmt.where(StockAdjustment.status == status)
    rows, total = inventory_repo.page(db, stmt, (StockAdjustment.created_at.desc(),), page, size)
    return {"items": [_adjustment_out(a, p) for a, p in rows], "total": total, "page": page, "size": size}


def decide_adjustment(db: Session, user: User, adjustment_id: uuid.UUID, *, approve: bool) -> dict:
    adjustment = db.scalars(
        select(StockAdjustment).where(StockAdjustment.id == adjustment_id).with_for_update()
    ).first()
    if adjustment is None:
        raise NotFound("adjustment_not_found", "Ajustement introuvable.")
    _ensure_store(user, adjustment.store_id)
    if adjustment.status != OperationStatus.PENDING:
        db.rollback()
        raise Conflict("already_decided", "Cet ajustement a déjà été traité.")
    product = _require_product(db, adjustment.product_id)
    try:
        if approve:
            _apply_adjustment(db, adjustment, user)
        else:
            adjustment.status = OperationStatus.REJECTED
            adjustment.decided_by = user.id
            adjustment.decided_at = _now()
            audit_service.record(
                db,
                user,
                audit_service.ADJUSTMENT_DECIDED,
                "inventory",
                adjustment.product_id,
                decision="rejected",
            )
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(adjustment)
    return _adjustment_out(adjustment, product)


# ---------------------------------------------------------------------------
# Stock faible (A-INV-04)
# ---------------------------------------------------------------------------
def _csv_cell(value: object) -> str:
    """Neutralise l'injection de formules dans un tableur (=, +, -, @, tabulation, retour)."""
    text = "" if value is None else str(value)
    return f"'{text}" if text[:1] in ("=", "+", "-", "@", "\t", "\r") else text


def low_stock_csv(db: Session, store_id: uuid.UUID) -> str:
    """Articles en stock faible ou en rupture du magasin, triés par SKU, au format CSV (UTF-8, `;`)."""
    _require_store(db, store_id)
    available = Inventory.on_hand - Inventory.reserved
    rows = db.execute(
        select(Inventory, Product)
        .join(Product, Product.id == Inventory.product_id)
        .where(
            Inventory.store_id == store_id,
            Product.is_active.is_(True),
            available <= Inventory.reorder_threshold,
        )
        .order_by(Product.sku)
    ).all()
    buffer = io.StringIO()
    writer = csv.writer(buffer, delimiter=";", lineterminator="\r\n")
    writer.writerow(["sku", "nom", "en_main", "reserve", "disponible", "seuil", "a_commander", "statut"])
    for inventory, product in rows:
        free = inventory.on_hand - inventory.reserved
        writer.writerow(
            [
                _csv_cell(product.sku),
                _csv_cell(product.name_fr),
                inventory.on_hand,
                inventory.reserved,
                free,
                inventory.reorder_threshold,
                max(inventory.reorder_threshold * 2 - free, 1),
                inventory_service.availability_status(
                    inventory.on_hand, inventory.reserved, inventory.reorder_threshold
                ),
            ]
        )
    return buffer.getvalue()


# ---------------------------------------------------------------------------
# Transferts (A-INV-07)
# ---------------------------------------------------------------------------
def _transfer_out(transfer: StockTransfer, sku: str) -> dict:
    return {
        "id": transfer.id,
        "from_store_id": transfer.from_store_id,
        "to_store_id": transfer.to_store_id,
        "product_id": transfer.product_id,
        "sku": sku,
        "quantity": transfer.quantity,
        "note": transfer.note,
        "status": transfer.status,
        "requested_by": transfer.requested_by,
        "decided_by": transfer.decided_by,
        "decided_at": transfer.decided_at,
        "created_at": transfer.created_at,
    }


def request_transfer(
    db: Session,
    user: User,
    *,
    from_store_id: uuid.UUID,
    to_store_id: uuid.UUID,
    product_id: uuid.UUID,
    quantity: int,
    note: str | None,
) -> dict:
    _ensure_store(user, to_store_id)
    _require_store(db, from_store_id)
    _require_store(db, to_store_id)
    product = _require_product(db, product_id)
    if not product.is_active:
        raise ValidationFailed("product_inactive", "Produit retiré du catalogue.")
    transfer = StockTransfer(
        from_store_id=from_store_id,
        to_store_id=to_store_id,
        product_id=product_id,
        quantity=quantity,
        note=(note or "").strip() or None,
        status=OperationStatus.PENDING,
        requested_by=user.id,
    )
    db.add(transfer)
    db.commit()
    db.refresh(transfer)
    return _transfer_out(transfer, product.sku)


def list_transfers(
    db: Session, store_id: uuid.UUID, *, status: OperationStatus | None, page: int, size: int
) -> dict:
    _require_store(db, store_id)
    stmt = (
        select(StockTransfer, Product.sku)
        .join(Product, Product.id == StockTransfer.product_id)
        .where((StockTransfer.from_store_id == store_id) | (StockTransfer.to_store_id == store_id))
    )
    if status is not None:
        stmt = stmt.where(StockTransfer.status == status)
    rows, total = inventory_repo.page(db, stmt, (StockTransfer.created_at.desc(),), page, size)
    return {"items": [_transfer_out(t, sku) for t, sku in rows], "total": total, "page": page, "size": size}


def decide_transfer(db: Session, user: User, transfer_id: uuid.UUID, decision: str) -> dict:
    """`confirm` ou `reject` par le magasin d'origine; `cancel` par le magasin destinataire."""
    transfer = db.scalars(
        select(StockTransfer).where(StockTransfer.id == transfer_id).with_for_update()
    ).first()
    if transfer is None:
        raise NotFound("transfer_not_found", "Transfert introuvable.")
    _ensure_store(user, transfer.to_store_id if decision == "cancel" else transfer.from_store_id)
    if transfer.status != OperationStatus.PENDING:
        db.rollback()
        raise Conflict("already_decided", "Ce transfert a déjà été traité.")
    product = _require_product(db, transfer.product_id)
    try:
        if decision == "confirm":
            inventory_repo.create_missing_inventory_rows(db, transfer.to_store_id, [transfer.product_id])
            reason = f"Transfert {str(transfer.id)[:8]}"
            # Verrous toujours dans le même ordre (par magasin) : pas d'interblocage entre transferts croisés.
            moves = sorted(
                [
                    (transfer.from_store_id, StockMovementType.TRANSFER_OUT, -transfer.quantity),
                    (transfer.to_store_id, StockMovementType.TRANSFER_IN, transfer.quantity),
                ],
                key=lambda move: str(move[0]),
            )
            if db.get(Inventory, (transfer.product_id, transfer.from_store_id)) is None:
                raise ValidationFailed("insufficient_stock", "Stock insuffisant au magasin d'origine.")
            for store_id, movement_type, quantity in moves:
                inventory_service.record_movement(
                    db,
                    product_id=transfer.product_id,
                    store_id=store_id,
                    type=movement_type,
                    quantity=quantity,
                    reason=reason,
                    actor_id=user.id,
                )
            transfer.status = OperationStatus.APPLIED
        elif decision == "reject":
            transfer.status = OperationStatus.REJECTED
        else:
            transfer.status = OperationStatus.CANCELLED
        transfer.decided_by = user.id
        transfer.decided_at = _now()
        audit_service.record(
            db,
            user,
            audit_service.TRANSFER_DECIDED,
            "inventory",
            transfer.product_id,
            decision=decision,
            quantity=transfer.quantity,
            from_store_id=transfer.from_store_id,
            to_store_id=transfer.to_store_id,
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(transfer)
    return _transfer_out(transfer, product.sku)


# ---------------------------------------------------------------------------
# Retours (A-INV-06)
# ---------------------------------------------------------------------------
def _picked_up_at(db: Session, order_id: uuid.UUID) -> datetime | None:
    return db.scalar(
        select(func.max(OrderStatusHistory.created_at)).where(
            OrderStatusHistory.order_id == order_id, OrderStatusHistory.to_status == OrderStatus.PICKED_UP
        )
    )


def _return_out(db: Session, order_return: OrderReturn, order: Order) -> dict:
    names = dict(
        db.execute(
            select(OrderItem.product_id, OrderItem.product_name_snapshot).where(
                OrderItem.order_id == order.id
            )
        ).all()
    )
    lines = db.scalars(select(OrderReturnLine).where(OrderReturnLine.return_id == order_return.id)).all()
    return {
        "id": order_return.id,
        "order_id": order.id,
        "order_number": order.number,
        "store_id": order_return.store_id,
        "reason": order_return.reason,
        "refund_cents": order_return.refund_cents,
        "refunded": order_return.stripe_refund_id is not None,
        "lines": [
            {
                "product_id": line.product_id,
                "name": names.get(line.product_id, ""),
                "quantity": line.quantity,
                "resellable": line.resellable,
                "refund_cents": line.refund_cents,
            }
            for line in lines
        ],
        "created_at": order_return.created_at,
    }


def create_return(
    db: Session,
    user: User,
    *,
    store_id: uuid.UUID,
    order_number: str,
    lines: list[tuple[uuid.UUID, int, bool]],
    reason: str,
    refund,
) -> dict:
    """Enregistre le retour; `refund(intent_id, amount_cents, idempotency_key)` émet le remboursement."""
    _require_store(db, store_id)
    order = db.scalars(
        select(Order).where(func.upper(Order.number) == order_number.strip().upper()).with_for_update()
    ).first()
    if order is None or order.store_id != store_id:
        # Même réponse pour une commande d'un autre magasin : pas d'énumération (A-D4).
        raise NotFound("order_not_found", "Commande introuvable dans ce magasin.")
    if order.status != OrderStatus.PICKED_UP:
        raise ValidationFailed(
            "order_not_picked_up", "Seule une commande cueillie peut faire l'objet d'un retour."
        )
    picked_up_at = _picked_up_at(db, order.id)
    if picked_up_at is None or _now() - picked_up_at > RETURN_WINDOW:
        raise ValidationFailed("return_window_expired", "Le délai de retour de 30 jours est dépassé.")

    bought = {
        item.product_id: item
        for item in db.scalars(select(OrderItem).where(OrderItem.order_id == order.id)).all()
    }
    returned = dict(
        db.execute(
            select(OrderReturnLine.product_id, func.sum(OrderReturnLine.quantity))
            .join(OrderReturn, OrderReturn.id == OrderReturnLine.return_id)
            .where(OrderReturn.order_id == order.id)
            .group_by(OrderReturnLine.product_id)
        ).all()
    )
    already_refunded = int(
        db.scalar(
            select(func.coalesce(func.sum(OrderReturn.refund_cents), 0)).where(
                OrderReturn.order_id == order.id
            )
        )
        or 0
    )
    for product_id, quantity, _ in lines:
        item = bought.get(product_id)
        if item is None:
            raise ValidationFailed("product_not_in_order", "Un article ne fait pas partie de cette commande.")
        if quantity > item.quantity - int(returned.get(product_id, 0)):
            raise ValidationFailed(
                "return_quantity_exceeded", "Quantité retournée supérieure à la quantité achetée."
            )

    # Remboursement au prorata du sous-total : la remise et les taxes suivent la même proportion.
    line_refunds = []
    for product_id, quantity, resellable in lines:
        share = bought[product_id].unit_price_cents * quantity
        amount = round(order.total_cents * share / order.subtotal_cents) if order.subtotal_cents else 0
        line_refunds.append((product_id, quantity, resellable, amount))
    total_refund = min(sum(r[3] for r in line_refunds), order.total_cents - already_refunded)

    order_return = OrderReturn(
        order_id=order.id,
        store_id=store_id,
        reason=reason.strip(),
        refund_cents=total_refund,
        actor_id=user.id,
    )
    try:
        db.add(order_return)
        db.flush()
        for product_id, quantity, resellable, amount in line_refunds:
            db.add(
                OrderReturnLine(
                    return_id=order_return.id,
                    product_id=product_id,
                    quantity=quantity,
                    resellable=resellable,
                    refund_cents=amount,
                )
            )
            if resellable:
                inventory_repo.create_missing_inventory_rows(db, store_id, [product_id])
                inventory_service.record_movement(
                    db,
                    product_id=product_id,
                    store_id=store_id,
                    type=StockMovementType.RETURN,
                    quantity=quantity,
                    reason=f"Retour de la commande {order.number}",
                    actor_id=user.id,
                )
        if total_refund > 0 and order.stripe_payment_intent_id:
            result = refund(order.stripe_payment_intent_id, total_refund, f"return-{order_return.id}")
            order_return.stripe_refund_id = result.get("id")
        audit_service.record(
            db,
            user,
            audit_service.RETURN_RECORDED,
            "order",
            order.id,
            number=order.number,
            refund_cents=total_refund,
            lines=[[pid, qty, resellable] for pid, qty, resellable, _ in line_refunds],
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(order_return)
    return _return_out(db, order_return, order)
