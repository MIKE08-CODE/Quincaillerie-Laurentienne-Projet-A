"""Commandes vues par le client (A-ORD-07 suivi, A-PCK-01 code QR, défi A-D4; #74).

- Un client ne voit QUE ses commandes : la commande d'un autre client répond 404, comme si elle
  n'existait pas (IDOR, A-D4). Le personnel passe par les routes /staff.
- L'historique montré au client contient les statuts et leurs heures, jamais l'identité du personnel.
"""

import uuid

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import Conflict, NotFound
from app.models import Order, OrderItem, OrderStatus, OrderStatusHistory, Store, User
from app.repositories import order_repository
from app.services import pickup_token


def _owned(db: Session, user: User, order_id: uuid.UUID) -> Order:
    order = db.get(Order, order_id)
    if order is None or order.user_id != user.id:
        raise NotFound("order_not_found", "Commande introuvable.")
    return order


def ready_at(db: Session, order_id: uuid.UUID):
    """Heure du (dernier) passage à `ready_for_pickup`, lue dans l'historique."""
    return db.scalar(
        select(func.max(OrderStatusHistory.created_at)).where(
            OrderStatusHistory.order_id == order_id,
            OrderStatusHistory.to_status == OrderStatus.READY_FOR_PICKUP,
        )
    )


def picked_up_at(db: Session, order_id: uuid.UUID):
    """Heure de la cueillette (A-PCK-03), lue dans l'historique."""
    return db.scalar(
        select(func.max(OrderStatusHistory.created_at)).where(
            OrderStatusHistory.order_id == order_id, OrderStatusHistory.to_status == OrderStatus.PICKED_UP
        )
    )


def _summary(order: Order, store_name: str) -> dict:
    return {
        "id": order.id,
        "number": order.number,
        "status": order.status,
        "store_id": order.store_id,
        "store_name": store_name,
        "total_cents": order.total_cents,
        "created_at": order.created_at,
    }


def list_orders(db: Session, user: User, *, page: int, size: int) -> dict:
    base = select(Order, Store.name).join(Store, Store.id == Order.store_id).where(Order.user_id == user.id)
    total = db.scalar(select(func.count()).select_from(base.subquery()))
    rows = db.execute(
        base.order_by(Order.created_at.desc(), Order.id.desc()).offset((page - 1) * size).limit(size)
    ).all()
    return {
        "items": [_summary(o, name) for o, name in rows],
        "page": page,
        "size": size,
        "total": int(total or 0),
    }


def order_items(db: Session, order_id: uuid.UUID) -> list[dict]:
    items = db.scalars(
        select(OrderItem).where(OrderItem.order_id == order_id).order_by(OrderItem.product_name_snapshot)
    )
    return [
        {
            "product_id": i.product_id,
            "name": i.product_name_snapshot,
            "quantity": i.quantity,
            "unit_price_cents": i.unit_price_cents,
            "line_total_cents": i.unit_price_cents * i.quantity,
        }
        for i in items
    ]


def get_order(db: Session, user: User, order_id: uuid.UUID) -> dict:
    order = _owned(db, user, order_id)
    store = db.get(Store, order.store_id)
    history = [
        {"status": h.to_status, "at": h.created_at} for h in order_repository.list_history(db, order.id)
    ]
    return {
        **_summary(order, store.name),
        "subtotal_cents": order.subtotal_cents,
        "discount_cents": order.discount_cents,
        "gst_cents": order.gst_cents,
        "qst_cents": order.qst_cents,
        "items": order_items(db, order.id),
        "history": history,
    }


def pickup_qr(db: Session, user: User, order_id: uuid.UUID) -> dict:
    order = _owned(db, user, order_id)
    if order.status != OrderStatus.READY_FOR_PICKUP:
        raise Conflict("order_not_ready", "La commande n'est pas prête pour la cueillette.")
    when = ready_at(db, order.id)
    if when is None:  # incohérence de données : jamais de jeton sans passage enregistré à « prête »
        raise Conflict("order_not_ready", "La commande n'est pas prête pour la cueillette.")
    expires_at = pickup_token.expiry_for(when)
    token = pickup_token.sign(order.id, order.store_id, expires_at)
    return {"order_id": order.id, "token": token, "qr_payload": token, "expires_at": expires_at}
