"""Paiement d'un panier et expiration des commandes non payées (A-ORD-03, A-ORD-04, A-ORD-05; RA-A-01, 02, 09;
défis A-D1 et A-D2; décision du responsable sur #73 : expiration à 15 minutes, paiements tardifs).

`start_checkout` — en DEUX temps, pour ne jamais garder de verrou de stock pendant un appel réseau :
1. transaction locale : commandes échues expirées; panier contrôlé (non vide, magasin choisi, produits
   actifs); prix relus EN BASE et totaux calculés par le serveur (A-D2); commande `pending_payment` aux prix
   figés (RA-A-09); stock réservé TOUT OU RIEN sous verrou (A-D1, 409 `insufficient_stock`); validation;
2. appel à Stripe (PaymentIntent, clé d'idempotence = identifiant de la commande). En cas d'échec, la
   commande est aussitôt expirée et son stock libéré (compensation), puis 503.
Une commande `pending_payment` précédente du même client est annulée (stock libéré) : un client n'a
jamais deux réservations en attente.

`expire_due` — commandes `pending_payment` créées il y a plus de 15 minutes : `expired` (acteur SYSTÈME)
et stock libéré dans la MÊME transaction; le PaymentIntent est annulé chez Stripe. Si Stripe répond que le
paiement a déjà abouti, l'expiration est abandonnée pour cette commande (le webhook la confirmera).
Rejouer l'expiration est sans effet (`SKIP LOCKED`, statut final, libération idempotente).
"""

import logging
import secrets
import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.errors import Conflict, ServiceUnavailable, ValidationFailed
from app.models import Cart, CartItem, Order, OrderItem, OrderStatus, Product, Store, User
from app.payments.stripe_client import StripeClient, StripeError
from app.services import inventory_service, order_state, pricing

logger = logging.getLogger("app.payments")

RESERVATION_TTL = timedelta(minutes=15)  # A-ORD-04, RA-A-02


def _number() -> str:
    return "QL-" + secrets.token_hex(4).upper()


def expire_due(
    db: Session, client: StripeClient | None, *, now: datetime | None = None, limit: int = 50
) -> int:
    """Expire les commandes non payées depuis plus de 15 minutes. Renvoie le nombre d'expirations."""
    deadline = (now or datetime.now(UTC)) - RESERVATION_TTL
    due = db.scalars(
        select(Order.id)
        .where(Order.status == OrderStatus.PENDING_PAYMENT, Order.created_at < deadline)
        .order_by(Order.created_at)
        .limit(limit)
        .with_for_update(skip_locked=True)
    ).all()
    expired = 0
    for order_id in due:
        order = db.get(Order, order_id)
        if client is not None and order.stripe_payment_intent_id:
            try:
                client.cancel_payment_intent(
                    order.stripe_payment_intent_id, idempotency_key=f"expire-{order.id}"
                )
            except StripeError:
                # Déjà payé (Stripe refuse l'annulation) ou Stripe injoignable : on n'expire pas maintenant;
                # le webhook confirmera le paiement, ou une prochaine passe réessaiera.
                logger.warning(
                    "expiration reportée pour la commande %s (annulation Stripe refusée)", order.number
                )
                continue
        order_state.transition(db, order.id, OrderStatus.EXPIRED, order_state.SYSTEM)
        inventory_service.release_for_order(db, order.id)
        expired += 1
    db.commit()
    if expired:
        logger.info("expiration : %d commande(s) expirée(s), stock libéré", expired)
    return expired


def _cancel_previous_pending(db: Session, user: User, client: StripeClient | None) -> None:
    previous = db.scalars(
        select(Order)
        .where(Order.user_id == user.id, Order.status == OrderStatus.PENDING_PAYMENT)
        .with_for_update()
    ).all()
    for order in previous:
        if client is not None and order.stripe_payment_intent_id:
            try:
                client.cancel_payment_intent(
                    order.stripe_payment_intent_id, idempotency_key=f"replace-{order.id}"
                )
            except StripeError:
                raise Conflict(
                    "previous_payment_in_progress",
                    "Un paiement précédent est en cours de traitement. Réessayez dans un instant.",
                ) from None
        order_state.transition(db, order.id, OrderStatus.CANCELLED, user)
        inventory_service.release_for_order(db, order.id, actor_id=user.id)


def start_checkout(db: Session, user: User, client: StripeClient, *, publishable_key: str) -> dict:
    expire_due(db, client)

    cart = db.scalars(select(Cart).where(Cart.user_id == user.id)).first()
    rows = (
        db.execute(
            select(CartItem, Product)
            .join(Product, Product.id == CartItem.product_id)
            .where(CartItem.cart_id == cart.id)
        ).all()
        if cart
        else []
    )
    if not rows:
        raise ValidationFailed("empty_cart", "Votre panier est vide.")
    if cart.store_id is None:
        raise ValidationFailed("store_required", "Choisissez un magasin de cueillette.")
    inactive = [p.sku for _, p in rows if not p.is_active]
    if inactive:
        raise ValidationFailed(
            "product_inactive", f"Retirez du panier les produits retirés : {', '.join(inactive)}."
        )

    try:
        _cancel_previous_pending(db, user, client)
        # Prix relus EN BASE : le panier ne contient aucun prix, et la requête n'en accepte aucun (A-D2).
        totals = pricing.compute_totals([(p.price_cents, item.quantity) for item, p in rows])
        order = Order(
            number=_number(),
            user_id=user.id,
            store_id=cart.store_id,
            status=OrderStatus.PENDING_PAYMENT,
            subtotal_cents=totals.subtotal_cents,
            discount_cents=totals.discount_cents,
            gst_cents=totals.gst_cents,
            qst_cents=totals.qst_cents,
            total_cents=totals.total_cents,
        )
        db.add(order)
        db.flush()
        db.add_all(
            OrderItem(
                order_id=order.id,
                product_id=p.id,
                quantity=item.quantity,
                unit_price_cents=p.price_cents,
                product_name_snapshot=p.name_fr[:200],
            )
            for item, p in rows
        )
        inventory_service.reserve_for_order(
            db, order_id=order.id, store_id=cart.store_id, lines=[(p.id, item.quantity) for item, p in rows]
        )
        db.commit()
    except Exception:
        db.rollback()
        raise

    try:
        intent = client.create_payment_intent(
            amount_cents=order.total_cents, order_id=str(order.id), idempotency_key=f"checkout-{order.id}"
        )
    except StripeError:
        # Compensation : la réservation ne doit pas bloquer le stock 15 minutes pour un paiement impossible.
        order_state.transition(db, order.id, OrderStatus.EXPIRED, order_state.SYSTEM)
        inventory_service.release_for_order(db, order.id)
        db.commit()
        raise ServiceUnavailable(
            "payment_unavailable", "Le paiement est momentanément indisponible."
        ) from None
    order.stripe_payment_intent_id = intent.id
    db.commit()
    store = db.get(Store, order.store_id)
    logger.info("checkout : commande %s créée, %d ligne(s)", order.number, len(rows))
    return {
        "order_id": order.id,
        "number": order.number,
        "store_id": order.store_id,
        "store_name": store.name,
        "subtotal_cents": order.subtotal_cents,
        "discount_cents": order.discount_cents,
        "gst_cents": order.gst_cents,
        "qst_cents": order.qst_cents,
        "total_cents": order.total_cents,
        "client_secret": intent.client_secret,
        "publishable_key": publishable_key,
        "expires_at": order.created_at + RESERVATION_TTL,
    }


def clear_cart_after_payment(db: Session, order: Order) -> None:
    """Après la confirmation du paiement : le panier du client est vidé (la commande garde l'instantané)."""
    cart = db.scalars(select(Cart).where(Cart.user_id == order.user_id)).first()
    if cart is not None:
        ordered = select(OrderItem.product_id).where(OrderItem.order_id == order.id)
        db.execute(delete(CartItem).where(CartItem.cart_id == cart.id, CartItem.product_id.in_(ordered)))


__all__ = ["RESERVATION_TTL", "clear_cart_after_payment", "expire_due", "start_checkout", "uuid"]
