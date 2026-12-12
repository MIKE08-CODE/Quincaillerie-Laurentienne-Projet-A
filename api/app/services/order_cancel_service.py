"""Annulation et remboursement des commandes payées (A-ORD-09, A-PCK-04).

- Client (A-ORD-09) : seulement à l'état `paid`, avant le début de la préparation.
- Gérant ou administrateur (A-PCK-04) : `paid`, `preparing` ou `ready_for_pickup`, par exemple une
  commande non récupérée depuis 7 jours.

Les droits sont ceux de la machine à états (`order_state.TRANSITIONS`). Dans UNE transaction :
`→ cancelled` (auteur et heure), libération de la réservation, remboursement Stripe complet
(clé d'idempotence `cancel-<commande>`), puis `cancelled → refunded` par le système. Si Stripe refuse ou
ne répond pas, tout est annulé : la commande garde son statut et son stock réservé.
"""

import uuid
from collections.abc import Callable
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import NotFound, ServiceUnavailable
from app.models import Order, OrderStatus, OrderStatusHistory, Store, User
from app.services import inventory_service, order_service, order_state

STALE_AFTER = timedelta(days=7)

Refund = Callable[[str, str], dict]


def cancel(db: Session, actor: User, order_id: uuid.UUID, refund: Refund | None) -> Order:
    """Annule la commande et la rembourse. `refund(intent_id, idempotency_key)` appelle Stripe."""
    try:
        order = order_state.transition(db, order_id, OrderStatus.CANCELLED, actor)
        inventory_service.release_for_order(db, order.id, actor_id=actor.id)
        if order.stripe_payment_intent_id:
            if refund is None:
                raise ServiceUnavailable(
                    "payments_unavailable", "Remboursement impossible : paiements non configurés."
                )
            refund(order.stripe_payment_intent_id, f"cancel-{order.id}")
            order_state.transition(db, order.id, OrderStatus.REFUNDED, order_state.SYSTEM)
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(order)
    return order


def stale_orders(db: Session, store_id: uuid.UUID, *, now: datetime | None = None) -> list[dict]:
    """Commandes prêtes depuis plus de 7 jours dans ce magasin, de la plus ancienne à la plus récente."""
    if db.get(Store, store_id) is None:
        raise NotFound("store_not_found", "Magasin introuvable.")
    limit = (now or datetime.now(UTC)) - STALE_AFTER
    ready_at = (
        select(OrderStatusHistory.order_id, func.max(OrderStatusHistory.created_at).label("ready_at"))
        .where(OrderStatusHistory.to_status == OrderStatus.READY_FOR_PICKUP)
        .group_by(OrderStatusHistory.order_id)
        .subquery()
    )
    rows = db.execute(
        select(Order, ready_at.c.ready_at, User)
        .join(ready_at, ready_at.c.order_id == Order.id)
        .join(User, User.id == Order.user_id)
        .where(
            Order.store_id == store_id,
            Order.status == OrderStatus.READY_FOR_PICKUP,
            ready_at.c.ready_at < limit,
        )
        .order_by(ready_at.c.ready_at)
    ).all()
    current = now or datetime.now(UTC)
    return [
        {
            "id": order.id,
            "number": order.number,
            "customer": f"{customer.first_name} {customer.last_name[:1]}.",
            "total_cents": order.total_cents,
            "ready_at": ready,
            "days_waiting": (current - ready).days,
            "items": order_service.order_items(db, order.id),
        }
        for order, ready, customer in rows
    ]
