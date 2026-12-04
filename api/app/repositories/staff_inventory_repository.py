"""Accès aux données du stock pour les routes du personnel (A-INV-01, A-INV-02). Aucune règle métier ici.

Les fonctions font `flush()` au besoin mais ne valident jamais la transaction : le service décide.
"""

import uuid

from sqlalchemy import Select, func, or_, select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.models import Inventory, Product, StockMovement, StockMovementType


def inventory_query(store_id: uuid.UUID, q: str | None, status: str | None) -> Select:
    """Lignes d'inventaire du magasin, jointes au produit, avec filtres de texte et de statut."""
    available = Inventory.on_hand - Inventory.reserved
    stmt = (
        select(Inventory, Product)
        .join(Product, Product.id == Inventory.product_id)
        .where(Inventory.store_id == store_id)
    )
    if q:
        escaped = q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        pattern = f"%{escaped}%"
        stmt = stmt.where(
            or_(
                Product.sku.ilike(pattern, escape="\\"),
                Product.name_fr.ilike(pattern, escape="\\"),
                Product.name_en.ilike(pattern, escape="\\"),
            )
        )
    if status == "out_of_stock":
        stmt = stmt.where(available <= 0)
    elif status == "low_stock":
        stmt = stmt.where(available > 0, available <= Inventory.reorder_threshold)
    elif status == "in_stock":
        stmt = stmt.where(available > Inventory.reorder_threshold)
    return stmt


def page(db: Session, stmt: Select, order_by, page_number: int, size: int) -> tuple[list, int]:
    total = db.scalar(select(func.count()).select_from(stmt.order_by(None).subquery()))
    rows = db.execute(stmt.order_by(*order_by).offset((page_number - 1) * size).limit(size)).all()
    return list(rows), int(total or 0)


def movements_query(store_id: uuid.UUID, product_id: uuid.UUID | None, movement_type: str | None) -> Select:
    stmt = (
        select(StockMovement, Product.sku)
        .join(Product, Product.id == StockMovement.product_id)
        .where(StockMovement.store_id == store_id)
    )
    if product_id is not None:
        stmt = stmt.where(StockMovement.product_id == product_id)
    if movement_type is not None:
        stmt = stmt.where(StockMovement.type == StockMovementType(movement_type))
    return stmt


def products_by_id(db: Session, product_ids: list[uuid.UUID]) -> dict[uuid.UUID, Product]:
    return {p.id: p for p in db.scalars(select(Product).where(Product.id.in_(product_ids)))}


def create_missing_inventory_rows(db: Session, store_id: uuid.UUID, product_ids: list[uuid.UUID]) -> None:
    """Crée à 0 les lignes d'inventaire absentes, sans conflit avec une autre transaction simultanée."""
    if not product_ids:
        return
    db.execute(
        insert(Inventory)
        .values(
            [
                {"product_id": pid, "store_id": store_id, "on_hand": 0, "reserved": 0, "reorder_threshold": 0}
                for pid in product_ids
            ]
        )
        .on_conflict_do_nothing(index_elements=["product_id", "store_id"])
    )


def lock_receipt_reference(db: Session, store_id: uuid.UUID, reference: str) -> None:
    """Verrou consultatif jusqu'à la fin de la transaction : deux réceptions du même bordereau dans le
    même magasin s'exécutent l'une après l'autre, et la seconde voit la première."""
    db.execute(
        text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))"),
        {"key": f"receipt:{store_id}:{reference}"},
    )


def receipt_exists(db: Session, store_id: uuid.UUID, reason: str) -> bool:
    return (
        db.scalar(
            select(StockMovement.id)
            .where(
                StockMovement.store_id == store_id,
                StockMovement.type == StockMovementType.RECEIPT,
                StockMovement.reason == reason,
            )
            .limit(1)
        )
        is not None
    )
