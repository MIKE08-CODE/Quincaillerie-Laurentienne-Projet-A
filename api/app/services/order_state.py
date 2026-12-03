"""Machine à états des commandes (A-ORD-07, RA-A-05, A-PCK-03, A-PCK-04).

    pending_payment → paid → preparing → ready_for_pickup → picked_up
    + cancelled, refunded, expired

Toutes les transitions autorisées sont dans UNE table (`TRANSITIONS`) : toute autre paire est refusée.
Chaque transition est horodatée avec son auteur dans `order_status_history`.

Ce module ne connaît ni FastAPI ni HTTP (ENF-11) et n'expose aucune route : il est appelé par les
fonctionnalités qui changent un statut (webhook Stripe et expiration #73, préparation et cueillette
au bureau). Il ne fait PAS de `commit` : l'appelant valide tout ensemble, p. ex. l'événement Stripe,
le passage à `paid` et le stock dans une seule transaction (tout ou rien), comme
`inventory_service.record_movement`.

Partage des responsabilités (choix E6) : ce module vérifie le RÔLE de l'acteur pour chaque
transition (règle d'affaires RA-A-05). Le contrôle du MAGASIN du personnel reste dans
`deps.require_store_access`, sur les routes du personnel.
"""

import enum
import uuid
from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app.core.errors import Conflict, Forbidden, NotFound
from app.models import Order, OrderStatus, OrderStatusHistory, User, UserRole
from app.repositories import order_repository


class _System:
    """Acteur « système » : webhook Stripe, expiration automatique, remboursement confirmé.

    Objet dédié plutôt que `None` : une route qui oublierait de passer l'utilisateur ne peut pas
    obtenir par accident les droits du système.
    """

    def __repr__(self) -> str:
        return "SYSTEM"


SYSTEM = _System()

Actor = User | _System


class _Who(enum.StrEnum):
    """Qui peut déclencher une transition."""

    SYSTEM = "system"
    OWNER = "owner"  # le client propriétaire de la commande
    STAFF = "staff"  # commis, gérant ou administrateur
    MANAGER = "manager"  # gérant ou administrateur (choix E5 : l'admin peut ce que peut le gérant)


S = OrderStatus

# Table UNIQUE des transitions autorisées : (de, vers) → qui peut la faire. 10 paires sur 64.
TRANSITIONS: dict[tuple[OrderStatus, OrderStatus], frozenset[_Who]] = {
    (S.PENDING_PAYMENT, S.PAID): frozenset({_Who.SYSTEM}),  # webhook Stripe vérifié (A-ORD-05)
    (S.PENDING_PAYMENT, S.EXPIRED): frozenset({_Who.SYSTEM}),  # 15 min sans paiement (A-ORD-04)
    (S.PENDING_PAYMENT, S.CANCELLED): frozenset({_Who.OWNER}),  # abandon avant paiement (E3)
    (S.PAID, S.PREPARING): frozenset({_Who.STAFF}),  # A-INV-05
    (S.PAID, S.CANCELLED): frozenset({_Who.OWNER, _Who.MANAGER}),  # RA-A-05, A-ORD-09
    (S.PREPARING, S.READY_FOR_PICKUP): frozenset({_Who.STAFF}),  # A-INV-05, déclenche le QR (A-PCK-01)
    (S.PREPARING, S.CANCELLED): frozenset({_Who.MANAGER}),  # RA-A-05 : après préparation, gérant seul
    (S.READY_FOR_PICKUP, S.PICKED_UP): frozenset({_Who.STAFF}),  # A-PCK-03
    (S.READY_FOR_PICKUP, S.CANCELLED): frozenset({_Who.MANAGER}),  # A-PCK-04 : non récupérée
    (S.CANCELLED, S.REFUNDED): frozenset({_Who.SYSTEM}),  # remboursement Stripe confirmé (E2)
}

# États finaux : aucune transition n'en part (picked_up, refunded, expired).
FINAL_STATUSES = frozenset(S) - {from_status for from_status, _ in TRANSITIONS}


def can_transition(from_status: OrderStatus, to_status: OrderStatus) -> bool:
    """Vrai si la paire est autorisée par la machine à états, quel que soit l'acteur."""
    return (from_status, to_status) in TRANSITIONS


def _roles_of(actor: Actor, order: Order) -> set[_Who]:
    """Ce que l'acteur est vis-à-vis de cette commande."""
    if isinstance(actor, _System):
        return {_Who.SYSTEM}
    who: set[_Who] = set()
    if actor.role == UserRole.CLIENT and actor.id == order.user_id:
        who.add(_Who.OWNER)
    if actor.role in (UserRole.CLERK, UserRole.MANAGER, UserRole.ADMIN):
        who.add(_Who.STAFF)
    if actor.role in (UserRole.MANAGER, UserRole.ADMIN):
        who.add(_Who.MANAGER)
    return who


def transition(db: Session, order_id: uuid.UUID, to_status: OrderStatus, actor: Actor) -> Order:
    """Fait passer la commande à `to_status` et l'inscrit dans l'historique. NE VALIDE PAS la transaction.

    Étapes :
    1. verrouille la commande (deux transitions simultanées ne peuvent pas toutes deux réussir);
    2. un client qui n'est pas le propriétaire reçoit 404, comme si la commande n'existait pas (IDOR, A-D4);
    3. paire (statut actuel → nouveau) absente de la table → 409 `invalid_order_transition`;
    4. acteur sans le droit requis → 403 `transition_not_allowed`;
    5. statut mis à jour + ligne d'historique (de, vers, auteur, heure).
    """
    order = order_repository.get_for_update(db, order_id)
    if order is None:
        raise NotFound("order_not_found", "Commande introuvable.")
    if isinstance(actor, User) and actor.role == UserRole.CLIENT and actor.id != order.user_id:
        raise NotFound("order_not_found", "Commande introuvable.")

    from_status = order.status
    allowed = TRANSITIONS.get((from_status, to_status))
    if allowed is None:
        raise Conflict(
            "invalid_order_transition",
            f"Une commande à l'état « {from_status} » ne peut pas passer à « {to_status} ».",
        )
    if not allowed & _roles_of(actor, order):
        raise Forbidden("transition_not_allowed", "Vous ne pouvez pas effectuer ce changement de statut.")

    order.status = to_status
    order_repository.add_history(
        db,
        OrderStatusHistory(
            order_id=order.id,
            from_status=from_status,
            to_status=to_status,
            actor_id=actor.id if isinstance(actor, User) else None,  # None = système
            # Heure Python plutôt que now() de PostgreSQL : now() est figée pour toute la transaction,
            # et plusieurs transitions dans une même transaction auraient la même heure.
            created_at=datetime.now(UTC),
        ),
    )
    return order
