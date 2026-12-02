"""Accès aux données des commandes et de leur historique de statuts. Aucune règle métier ici.

Les fonctions font `flush()` au besoin mais ne valident jamais la transaction : c'est l'appelant
(service) qui décide du `commit`, ou de tout annuler.
"""

import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Order, OrderStatusHistory


def get_for_update(db: Session, order_id: uuid.UUID) -> Order | None:
    """Commande verrouillée (`SELECT … FOR UPDATE`) jusqu'à la fin de la transaction.

    Deux transitions simultanées sur la même commande s'exécutent ainsi l'une après l'autre : la
    seconde relit le statut déjà modifié par la première.

    `populate_existing` : si la commande était DÉJÀ chargée dans la session (lecture avant la transition),
    SQLAlchemy renverrait sinon l'objet en mémoire avec son ancien statut, sans relire la ligne verrouillée.
    Défaut révélé par le test de cueillettes simultanées (#74) : 4 lectures du même code réussissaient.
    """
    stmt = (
        select(Order).where(Order.id == order_id).with_for_update().execution_options(populate_existing=True)
    )
    return db.scalars(stmt).first()


def add_history(db: Session, entry: OrderStatusHistory) -> OrderStatusHistory:
    db.add(entry)
    db.flush()
    return entry


def list_history(db: Session, order_id: uuid.UUID) -> list[OrderStatusHistory]:
    """Chronologie des statuts d'une commande, de la plus ancienne à la plus récente."""
    stmt = (
        select(OrderStatusHistory)
        .where(OrderStatusHistory.order_id == order_id)
        .order_by(OrderStatusHistory.created_at, OrderStatusHistory.id)
    )
    return list(db.scalars(stmt))
