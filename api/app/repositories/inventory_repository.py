"""Accès aux données des stocks (`inventory`) et du grand livre (`stock_movements`). Aucune règle ici.

Les fonctions font `flush()` au besoin mais ne valident jamais la transaction : c'est l'appelant qui
décide du `commit`, ou de tout annuler.
"""

import uuid

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Inventory, StockMovement, StockMovementType

# Mouvements qui modifient `inventory.reserved` (et non `on_hand`).
RESERVATION_TYPES = (StockMovementType.RESERVATION, StockMovementType.RELEASE)


def lock_row(db: Session, product_id: uuid.UUID, store_id: uuid.UUID) -> Inventory | None:
    """Ligne d'inventaire verrouillée (`SELECT … FOR UPDATE`) jusqu'à la fin de la transaction."""
    stmt = (
        select(Inventory)
        .where(Inventory.product_id == product_id, Inventory.store_id == store_id)
        .with_for_update()
    )
    return db.scalars(stmt).first()


def lock_rows(db: Session, store_id: uuid.UUID, product_ids: list[uuid.UUID]) -> dict[uuid.UUID, Inventory]:
    """Lignes d'inventaire d'un magasin, verrouillées TOUJOURS dans le même ordre (par `product_id`).

    Deux commandes qui contiennent les mêmes produits dans un ordre différent prennent ainsi les
    verrous dans le même ordre : aucune ne peut attendre l'autre indéfiniment (pas d'interblocage).
    Les produits sans ligne d'inventaire dans ce magasin sont absents du dictionnaire.
    """
    if not product_ids:
        return {}
    stmt = (
        select(Inventory)
        .where(Inventory.store_id == store_id, Inventory.product_id.in_(product_ids))
        .order_by(Inventory.product_id)
        .with_for_update()
    )
    return {row.product_id: row for row in db.scalars(stmt)}


def add_movement(db: Session, movement: StockMovement) -> StockMovement:
    """Ajoute une ligne au grand livre (en ajout seulement : jamais modifiée ni supprimée)."""
    db.add(movement)
    db.flush()
    return movement


def reservations_for_order(db: Session, order_id: uuid.UUID) -> list[tuple[uuid.UUID, uuid.UUID, int]]:
    """Réservations EN COURS d'une commande : (produit, magasin, quantité encore réservée > 0).

    Calculé à partir du grand livre (réservations − libérations) : il n'y a pas de table séparée qui
    pourrait diverger. Trié par produit (même ordre que `lock_rows`).
    """
    total = func.sum(StockMovement.quantity)
    stmt = (
        select(StockMovement.product_id, StockMovement.store_id, total)
        .where(StockMovement.order_id == order_id, StockMovement.type.in_(RESERVATION_TYPES))
        .group_by(StockMovement.product_id, StockMovement.store_id)
        .having(total > 0)
        .order_by(StockMovement.product_id)
    )
    return [(product_id, store_id, int(quantity)) for product_id, store_id, quantity in db.execute(stmt)]
