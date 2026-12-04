"""Stock du magasin vu par le personnel et réception de marchandises (A-INV-01, A-INV-02, défi A-D4).

Les fonctions ne connaissent ni FastAPI ni HTTP (ENF-11). Le contrôle du MAGASIN est fait par la route
(`deps.ensure_store_access`) avant tout appel.

Réception (A-INV-02) :
- tout ou rien : chaque ligne devient un mouvement `receipt` du grand livre, dans UNE transaction;
- les produits sont vérifiés AVANT toute écriture (inconnu → 404, retiré du catalogue → 422);
- les lignes d'inventaire absentes sont créées à 0, puis chaque ligne est verrouillée par
  `inventory_service.record_movement` (SELECT … FOR UPDATE), dans l'ordre des identifiants de produit
  pour éviter les interblocages entre deux réceptions simultanées;
- un même numéro de bordereau n'est reçu qu'une fois par magasin (409), même en cas de double envoi
  simultané (verrou consultatif PostgreSQL).
"""

import uuid

from sqlalchemy.orm import Session

from app.core.errors import Conflict, NotFound, ValidationFailed
from app.models import Inventory, Product, StockMovement, StockMovementType, Store, User
from app.repositories import staff_inventory_repository as repo
from app.services import inventory_service

RECEIPT_REASON = "Réception de marchandises"


def _receipt_reason(reference: str | None) -> str:
    return f"{RECEIPT_REASON} — bordereau {reference}" if reference else RECEIPT_REASON


def _item(inventory: Inventory, product) -> dict:
    return {
        "product_id": product.id,
        "store_id": inventory.store_id,
        "sku": product.sku,
        "name_fr": product.name_fr,
        "name_en": product.name_en,
        "on_hand": inventory.on_hand,
        "reserved": inventory.reserved,
        "available": inventory.on_hand - inventory.reserved,
        "reorder_threshold": inventory.reorder_threshold,
        "status": inventory_service.availability_status(
            inventory.on_hand, inventory.reserved, inventory.reorder_threshold
        ),
        "updated_at": inventory.updated_at,
    }


def _movement(movement, sku: str) -> dict:
    return {
        "id": movement.id,
        "store_id": movement.store_id,
        "product_id": movement.product_id,
        "sku": sku,
        "type": movement.type,
        "quantity_delta": movement.quantity,
        "reason": movement.reason,
        "actor_id": movement.actor_id,
        "order_id": movement.order_id,
        "created_at": movement.created_at,
    }


def _require_store(db: Session, store_id: uuid.UUID) -> None:
    if db.get(Store, store_id) is None:
        raise NotFound("store_not_found", "Magasin introuvable.")


def list_inventory(
    db: Session, store_id: uuid.UUID, *, q: str | None, status: str | None, page: int, size: int
) -> dict:
    _require_store(db, store_id)
    stmt = repo.inventory_query(store_id, q.strip() if q else None, status)
    rows, total = repo.page(db, stmt, [Product.sku], page, size)
    return {
        "items": [_item(inv, product) for inv, product in rows],
        "page": page,
        "size": size,
        "total": total,
    }


def list_movements(
    db: Session,
    store_id: uuid.UUID,
    *,
    product_id: uuid.UUID | None,
    movement_type: str | None,
    page: int,
    size: int,
) -> dict:
    _require_store(db, store_id)
    stmt = repo.movements_query(store_id, product_id, movement_type)
    rows, total = repo.page(db, stmt, [StockMovement.created_at.desc(), StockMovement.id.desc()], page, size)
    return {"items": [_movement(m, sku) for m, sku in rows], "page": page, "size": size, "total": total}


def receive(
    db: Session, user: User, store_id: uuid.UUID, lines: list[tuple[uuid.UUID, int]], reference: str | None
) -> dict:
    _require_store(db, store_id)
    product_ids = sorted(pid for pid, _ in lines)
    products = repo.products_by_id(db, product_ids)
    unknown = [pid for pid in product_ids if pid not in products]
    if unknown:
        raise NotFound("product_not_found", f"{len(unknown)} produit(s) introuvable(s) : rien n'a été reçu.")
    inactive = [products[pid].sku for pid in product_ids if not products[pid].is_active]
    if inactive:
        raise ValidationFailed(
            "product_inactive",
            f"Produit(s) retiré(s) du catalogue : {', '.join(inactive)}. Rien n'a été reçu.",
        )

    reason = _receipt_reason(reference)
    try:
        if reference:
            repo.lock_receipt_reference(db, store_id, reference)
            if repo.receipt_exists(db, store_id, reason):
                raise Conflict(
                    "duplicate_receipt", f"Le bordereau {reference} a déjà été reçu dans ce magasin."
                )
        repo.create_missing_inventory_rows(db, store_id, product_ids)
        quantities = dict(lines)
        movements = [
            inventory_service.record_movement(
                db,
                product_id=pid,
                store_id=store_id,
                type=StockMovementType.RECEIPT,
                quantity=quantities[pid],
                reason=reason,
                actor_id=user.id,
            )
            for pid in product_ids  # ordre stable des verrous : pas d'interblocage
        ]
        db.commit()
    except Exception:
        db.rollback()
        raise
    return {"movements": [_movement(m, products[m.product_id].sku) for m in movements]}


def reconciliation(db: Session, store_id: uuid.UUID) -> dict:
    """A-INV-01 : lignes du magasin dont `on_hand` diffère de la somme des mouvements physiques."""
    _require_store(db, store_id)
    discrepancies = [
        {"product_id": d.product_id, "on_hand": d.on_hand, "ledger_total": d.ledger_total}
        for d in inventory_service.find_discrepancies(db)
        if d.store_id == store_id and d.on_hand != d.ledger_total
    ]
    return {"store_id": store_id, "consistent": not discrepancies, "discrepancies": discrepancies}
