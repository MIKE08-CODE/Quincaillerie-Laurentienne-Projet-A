"""Courriels de suivi de commande (A-ORD-08) : confirmation, prête pour la cueillette, annulation.

Appelés en tâche d'arrière-plan APRÈS la validation de la transaction : ils ouvrent leur propre
session et ne lèvent jamais d'exception (voir `email_service._deliver`). Langue du client (ENF-10).
Les journaux ne contiennent ni l'adresse ni le contenu (ENF-13). Un compte anonymisé (A-PRV-03) ne
reçoit rien : son adresse est sur un domaine réservé.
"""

import logging
import uuid

from sqlalchemy import select

from app.core.config import get_settings
from app.db.session import SessionLocal
from app.models import Order, OrderItem, Store, User
from app.services import email_service

logger = logging.getLogger("app.email")

_TEXTS = {
    "confirmed": {
        "fr": (
            "Commande {number} confirmée",
            "Merci! Votre paiement est confirmé.\n\nCommande {number} — {store}\n{lines}\n"
            "Total : {total}\n\nNous vous écrirons dès qu'elle sera prête pour la cueillette.\n{link}",
        ),
        "en": (
            "Order {number} confirmed",
            "Thank you! Your payment is confirmed.\n\nOrder {number} — {store}\n{lines}\n"
            "Total: {total}\n\nWe will email you as soon as it is ready for pickup.\n{link}",
        ),
    },
    "ready": {
        "fr": (
            "Commande {number} prête pour la cueillette",
            "Votre commande {number} est prête au magasin {store}.\n{lines}\n\n"
            "Présentez le code QR de votre commande au comptoir (valable 7 jours) :\n{link}",
        ),
        "en": (
            "Order {number} ready for pickup",
            "Your order {number} is ready at the {store} store.\n{lines}\n\n"
            "Show your order's QR code at the counter (valid 7 days):\n{link}",
        ),
    },
    "cancelled": {
        "fr": (
            "Commande {number} annulée",
            "Votre commande {number} a été annulée. Le remboursement de {total} est en cours vers votre "
            "moyen de paiement.\n{link}",
        ),
        "en": (
            "Order {number} cancelled",
            "Your order {number} was cancelled. The refund of {total} is on its way to your payment "
            "method.\n{link}",
        ),
    },
}


def _money(cents: int, language: str) -> str:
    amount = f"{cents / 100:,.2f}"
    return f"{amount.replace(',', ' ').replace('.', ',')} $" if language == "fr" else f"${amount}"


def send(kind: str, order_id: uuid.UUID) -> bool:
    """Envoie le courriel `kind` (confirmed, ready, cancelled) au client de la commande."""
    with SessionLocal() as db:
        order = db.get(Order, order_id)
        if order is None:
            return False
        customer = db.get(User, order.user_id)
        if customer is None or not customer.is_active:  # compte désactivé ou anonymisé
            return False
        store = db.get(Store, order.store_id)
        items = db.scalars(select(OrderItem).where(OrderItem.order_id == order.id)).all()
        language = customer.language if customer.language in ("fr", "en") else "fr"
        subject, body = _TEXTS[kind][language]
        values = {
            "number": order.number,
            "store": store.name if store else "",
            "lines": "\n".join(f"- {item.quantity} × {item.product_name_snapshot}" for item in items),
            "total": _money(order.total_cents, language),
            "link": f"{get_settings().web_base_url}/commandes/{order.id}",
        }
        message = email_service.EmailMessage(
            to=customer.email, subject=subject.format(**values), body=body.format(**values)
        )
    return email_service._deliver(f"order_{kind}", message)  # noqa: SLF001 — même module de courriel


def send_for_payment_intent(intent_id: str) -> bool:
    with SessionLocal() as db:
        order_id = db.scalar(select(Order.id).where(Order.stripe_payment_intent_id == intent_id))
    return send("confirmed", order_id) if order_id else False
