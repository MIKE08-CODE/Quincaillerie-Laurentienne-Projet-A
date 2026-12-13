"""Vie privée du client (Loi 25) : exportation (A-PRV-02) et suppression du compte (A-PRV-03).

- L'exportation renvoie, en JSON, tous les renseignements personnels que l'application conserve sur
  la personne : profil, consentements, panier, commandes et leur historique. Elle n'inclut aucun
  secret (empreinte du mot de passe, secret MFA, jetons).
- La suppression anonymise le compte au lieu de l'effacer : les commandes restent liées à un compte
  sans renseignement personnel (dossiers financiers intacts, CA de A-PRV-03). Le courriel, le nom et
  le mot de passe sont remplacés, les sessions sont fermées, les consentements en vigueur retirés et
  le panier vidé. La connexion devient impossible.

Comme les autres services, ces fonctions ne connaissent ni FastAPI ni HTTP (ENF-11).
"""

import secrets
import uuid
from datetime import UTC, datetime

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core import security, security_log
from app.core.errors import AppError, Conflict, Forbidden
from app.models import (
    Cart,
    CartItem,
    Consent,
    Order,
    OrderItem,
    OrderStatus,
    OrderStatusHistory,
    Product,
    Store,
    User,
    UserRole,
)
from app.models.auth_token import OneTimeToken
from app.repositories import token_repository, user_repository

# Une suppression est refusée tant qu'une commande payée n'est ni récupérée ni annulée : le client
# doit pouvoir la retirer en magasin, et le personnel doit pouvoir le reconnaître au comptoir.
OPEN_ORDER_STATUSES = (OrderStatus.PAID, OrderStatus.PREPARING, OrderStatus.READY_FOR_PICKUP)
ANONYMOUS_DOMAIN = "anonyme.invalid"  # domaine réservé (RFC 2606) : aucun courriel ne peut y partir


def _iso(value: datetime | None) -> str | None:
    return value.isoformat() if value else None


def export_personal_data(db: Session, user: User) -> dict:
    """Tous les renseignements personnels conservés sur `user`, dans un format portable (A-PRV-02)."""
    consents = db.scalars(
        select(Consent).where(Consent.user_id == user.id).order_by(Consent.granted_at)
    ).all()

    cart_section: dict | None = None
    cart = db.scalars(select(Cart).where(Cart.user_id == user.id)).first()
    if cart is not None:
        rows = db.execute(
            select(Product.sku, Product.name_fr, CartItem.quantity)
            .join(Product, Product.id == CartItem.product_id)
            .where(CartItem.cart_id == cart.id)
            .order_by(Product.sku)
        ).all()
        cart_section = {
            "store_id": str(cart.store_id) if cart.store_id else None,
            "items": [{"sku": sku, "name": name, "quantity": qty} for sku, name, qty in rows],
        }

    orders = db.scalars(select(Order).where(Order.user_id == user.id).order_by(Order.created_at)).all()
    store_names = dict(db.execute(select(Store.id, Store.name)).all())
    order_sections = []
    for order in orders:
        items = db.scalars(select(OrderItem).where(OrderItem.order_id == order.id)).all()
        history = db.scalars(
            select(OrderStatusHistory)
            .where(OrderStatusHistory.order_id == order.id)
            .order_by(OrderStatusHistory.created_at)
        ).all()
        order_sections.append(
            {
                "number": order.number,
                "status": order.status.value,
                "store": store_names.get(order.store_id),
                "created_at": _iso(order.created_at),
                "subtotal_cents": order.subtotal_cents,
                "discount_cents": order.discount_cents,
                "gst_cents": order.gst_cents,
                "qst_cents": order.qst_cents,
                "total_cents": order.total_cents,
                "items": [
                    {
                        "name": item.product_name_snapshot,
                        "quantity": item.quantity,
                        "unit_price_cents": item.unit_price_cents,
                    }
                    for item in items
                ],
                "history": [{"status": h.to_status.value, "at": _iso(h.created_at)} for h in history],
            }
        )

    return {
        "exported_at": datetime.now(UTC).isoformat(),
        "profile": {
            "id": str(user.id),
            "email": user.email,
            "first_name": user.first_name,
            "last_name": user.last_name,
            "language": user.language,
            "role": user.role.value,
            "created_at": _iso(user.created_at),
            "email_verified_at": _iso(user.email_verified_at),
            "last_login_at": _iso(user.last_login_at),
            "mfa_enabled": user.mfa_enabled,
        },
        "consents": [
            {
                "type": c.type.value,
                "version": c.version,
                "granted_at": _iso(c.granted_at),
                "revoked_at": _iso(c.revoked_at),
            }
            for c in consents
        ],
        "cart": cart_section,
        "orders": order_sections,
    }


def delete_account(db: Session, user: User, *, password: str) -> None:
    """Anonymise le compte du client (A-PRV-03). Le mot de passe actuel est exigé : un jeton d'accès
    volé ne suffit pas à supprimer un compte."""
    if user.role is not UserRole.CLIENT:
        # Le personnel est désactivé par un administrateur (A-ADM-02), sans perte d'historique.
        raise Forbidden("client_only", "Seul un compte client peut demander sa suppression.")
    locked = user_repository.lock_by_id(db, user.id)
    if locked is None or locked.anonymized_at is not None:
        raise Forbidden("account_deleted", "Ce compte a déjà été supprimé.")
    if not security.verify_password(password, locked.password_hash):
        raise AppError("invalid_password", "Mot de passe incorrect.")
    open_order = db.scalars(
        select(Order.id).where(Order.user_id == locked.id, Order.status.in_(OPEN_ORDER_STATUSES)).limit(1)
    ).first()
    if open_order is not None:
        raise Conflict(
            "open_orders",
            "Une commande payée est en cours : récupérez-la ou annulez-la avant de supprimer le compte.",
        )

    now = datetime.now(UTC)
    reference = uuid.uuid4().hex[:12]
    locked.email = f"supprime-{reference}@{ANONYMOUS_DOMAIN}"
    locked.first_name = "Client"
    locked.last_name = f"supprimé {reference}"
    # Empreinte d'un secret aléatoire jeté aussitôt : aucun mot de passe ne correspond plus.
    locked.password_hash = security.hash_password(secrets.token_urlsafe(32))
    locked.is_active = False
    locked.mfa_enabled = False
    locked.mfa_secret_encrypted = None
    locked.mfa_last_used_step = None
    locked.failed_login_count = 0
    locked.locked_until = None
    locked.tokens_valid_after = now
    locked.anonymized_at = now

    token_repository.revoke_all_refresh_tokens(db, locked.id, now)
    db.execute(delete(OneTimeToken).where(OneTimeToken.user_id == locked.id))
    for consent in db.scalars(
        select(Consent).where(Consent.user_id == locked.id, Consent.revoked_at.is_(None))
    ).all():
        consent.revoked_at = now
    cart = db.scalars(select(Cart).where(Cart.user_id == locked.id)).first()
    if cart is not None:
        db.delete(cart)
    db.commit()
    security_log.security_event(security_log.ACCOUNT_DELETED, locked.id)
