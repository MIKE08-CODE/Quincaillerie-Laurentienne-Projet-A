"""Traitement des webhooks Stripe (A-ORD-05, A-ORD-06, défi A-D3; décision de #73 sur les paiements tardifs).

- Idempotence : l'identifiant de l'événement Stripe est la CLÉ PRIMAIRE de `payment_events`; l'insertion
  se fait avec `ON CONFLICT DO NOTHING`. Un événement rejoué (ou livré deux fois en même temps) n'est traité
  qu'une seule fois : une seule transition vers `paid`, aucun double remboursement.
- `payment_intent.succeeded` :
  - commande `pending_payment` dont le montant et la devise correspondent → `paid` (acteur SYSTÈME, A-ORD-05);
  - commande déjà `expired` ou `cancelled` (paiement TARDIF) → remboursement automatique, clé d'idempotence
    dérivée de l'événement; la commande reste dans son état final;
  - montant ou devise différents → rien n'est confirmé, incident journalisé (sans données de carte);
  - commande déjà payée ou au-delà → aucun effet.
- Le contenu stocké est RÉDUIT au strict nécessaire (identifiants, montant, devise, statut) : aucune donnée
  personnelle du client n'est recopiée depuis Stripe.
Tout se fait dans une transaction : si le remboursement échoue, rien n'est enregistré et Stripe renverra
l'événement (il réessaie tant qu'il ne reçoit pas une réponse 2xx).
"""

import logging
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.models import Order, OrderStatus, PaymentEvent
from app.payments.stripe_client import StripeClient
from app.services import order_state

logger = logging.getLogger("app.payments")

LATE_STATUSES = (OrderStatus.EXPIRED, OrderStatus.CANCELLED)


def _summary(event: dict) -> dict:
    obj = (event.get("data") or {}).get("object") or {}
    return {
        "object_id": obj.get("id"),
        "amount": obj.get("amount_received", obj.get("amount")),
        "currency": obj.get("currency"),
        "status": obj.get("status"),
    }


def handle_event(db: Session, event: dict, client: StripeClient | None) -> str:
    """Traite un événement dont la signature a DÉJÀ été vérifiée. Renvoie le résultat (pour le journal)."""
    event_id, event_type = str(event.get("id", "")), str(event.get("type", ""))
    if not event_id.startswith("evt_") or not event_type:
        raise ValueError("Événement Stripe incomplet.")

    inserted = db.execute(
        insert(PaymentEvent)
        .values(stripe_event_id=event_id, type=event_type[:100], payload=_summary(event))
        .on_conflict_do_nothing(index_elements=["stripe_event_id"])
        .returning(PaymentEvent.stripe_event_id)
    ).first()
    if inserted is None:
        db.rollback()
        logger.info("stripe.webhook %s rejoué : déjà traité", event_type)
        return "duplicate"

    outcome = "ignored"
    if event_type == "payment_intent.succeeded":
        outcome = _payment_succeeded(db, event_id, (event.get("data") or {}).get("object") or {}, client)
    elif event_type == "payment_intent.payment_failed":
        outcome = "payment_failed"  # la commande reste en attente et expirera après 15 minutes

    db.get(PaymentEvent, event_id).processed_at = datetime.now(UTC)
    db.commit()
    logger.info("stripe.webhook %s → %s", event_type, outcome)
    return outcome


def _payment_succeeded(db: Session, event_id: str, intent: dict, client: StripeClient | None) -> str:
    intent_id = intent.get("id")
    order = db.scalars(
        select(Order).where(Order.stripe_payment_intent_id == intent_id).with_for_update()
    ).first()
    if order is None:
        logger.warning("stripe.webhook paiement sans commande connue")
        return "unknown_payment_intent"
    amount = intent.get("amount_received", intent.get("amount"))
    if amount != order.total_cents or intent.get("currency") != "cad":
        logger.warning("stripe.webhook montant ou devise différent de la commande %s", order.number)
        return "amount_mismatch"
    if order.status == OrderStatus.PENDING_PAYMENT:
        order_state.transition(db, order.id, OrderStatus.PAID, order_state.SYSTEM)
        from app.services.checkout_service import clear_cart_after_payment  # évite une importation circulaire

        clear_cart_after_payment(db, order)
        return "paid"
    if order.status in LATE_STATUSES:
        if client is None:
            raise RuntimeError("Paiement tardif : client Stripe non configuré pour rembourser.")
        client.refund(intent_id, idempotency_key=f"refund-{event_id}")
        logger.warning("stripe.webhook paiement tardif remboursé pour la commande %s", order.number)
        return "late_payment_refunded"
    return "already_processed"
