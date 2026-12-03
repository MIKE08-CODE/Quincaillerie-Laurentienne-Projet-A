"""Stocks : mouvements, réservations des commandes, disponibilité et réconciliation.

Exigences : A-INV-01, A-CAT-02, A-ORD-04, RA-A-02; défi A-D1 (survente des dernières unités).

Règles d'écriture :
- `on_hand` change TOUJOURS par un mouvement physique (`record_movement`, `sell_for_order`);
- `reserved` change TOUJOURS par un mouvement `reservation` ou `release` (`reserve_for_order`,
  `release_for_order`, `sell_for_order`);
- la ligne d'inventaire est verrouillée (`SELECT … FOR UPDATE`, ADR-001 : verrouillage PESSIMISTE) et
  le mouvement est écrit dans le grand livre dans la MÊME transaction que la mise à jour;
- aucune fonction ne valide la transaction : l'appelant fait `commit` (p. ex. `/checkout` valide la
  commande, la réservation et le paiement ensemble), ou annule tout.

Le grand livre est la source de vérité, vérifiée par `find_discrepancies` :
`on_hand` = somme des mouvements physiques et `reserved` = somme des réservations et libérations.
Les contraintes SQL refusent en dernier recours un stock négatif ou `reserved > on_hand`.
"""

import uuid
from dataclasses import dataclass

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import Conflict, ValidationFailed
from app.models import PHYSICAL_MOVEMENT_TYPES, Inventory, StockMovement, StockMovementType
from app.repositories import inventory_repository
from app.repositories.inventory_repository import RESERVATION_TYPES

IN_STOCK = "in_stock"
LOW_STOCK = "low_stock"
OUT_OF_STOCK = "out_of_stock"


def availability_status(on_hand: int, reserved: int, reorder_threshold: int) -> str:
    """Statut public calculé à partir du stock réel (A-CAT-02), jamais stocké comme texte.

    Rupture : disponible <= 0 · Stock faible : disponible <= seuil · En stock : au-dessus du seuil.
    """
    available = on_hand - reserved
    if available <= 0:
        return OUT_OF_STOCK
    if available <= reorder_threshold:
        return LOW_STOCK
    return IN_STOCK


def ensure_inventory(
    db: Session, product_id: uuid.UUID, store_id: uuid.UUID, *, reorder_threshold: int = 0
) -> Inventory:
    """Crée la ligne d'inventaire (stock 0) si elle n'existe pas encore, sans valider la transaction."""
    inventory = db.get(Inventory, (product_id, store_id))
    if inventory is None:
        inventory = Inventory(
            product_id=product_id,
            store_id=store_id,
            on_hand=0,
            reserved=0,
            reorder_threshold=reorder_threshold,
        )
        db.add(inventory)
        db.flush()
    return inventory


def record_movement(
    db: Session,
    *,
    product_id: uuid.UUID,
    store_id: uuid.UUID,
    type: StockMovementType,
    quantity: int,
    reason: str | None = None,
    actor_id: uuid.UUID | None = None,
) -> StockMovement:
    """Ajoute un mouvement PHYSIQUE et applique son effet sur `on_hand`, sous verrou de ligne.

    Ne valide pas la transaction : l'appelant fait `db.commit()` (ou annule tout en cas d'erreur).
    """
    if type not in PHYSICAL_MOVEMENT_TYPES:
        # reservation / release : liées à une commande, elles passent par reserve_for_order,
        # release_for_order et sell_for_order (qui tiennent le grand livre des réservations).
        raise ValidationFailed(
            "movement_type_not_supported", "Ce type de mouvement n'est pas encore pris en charge."
        )
    inventory = inventory_repository.lock_row(db, product_id, store_id)
    if inventory is None:
        raise ValidationFailed(
            "inventory_not_found", "Aucune ligne d'inventaire pour ce produit et ce magasin."
        )
    if inventory.on_hand + quantity < inventory.reserved:
        raise ValidationFailed("insufficient_stock", "Stock insuffisant pour ce mouvement.")
    movement = StockMovement(
        product_id=product_id,
        store_id=store_id,
        type=type,
        quantity=quantity,
        reason=reason,
        actor_id=actor_id,
    )
    db.add(movement)
    inventory.on_hand += quantity
    inventory.version += 1
    db.flush()
    return movement


def create_initial_stock(
    db: Session,
    *,
    product_id: uuid.UUID,
    store_id: uuid.UUID,
    quantity: int,
    reorder_threshold: int,
    reason: str,
) -> Inventory:
    """Crée une NOUVELLE ligne d'inventaire et son stock de départ par un mouvement `receipt`.

    Chemin d'écriture en lot (amorçage) : la ligne n'existe pas encore, donc aucun verrou n'est
    nécessaire; `on_hand` et le grand livre sont écrits dans la même transaction, et l'invariant
    `on_hand` = somme des mouvements est respecté dès la création. Ne valide pas la transaction.
    """
    inventory = Inventory(
        product_id=product_id,
        store_id=store_id,
        on_hand=quantity,
        reserved=0,
        reorder_threshold=reorder_threshold,
        version=1,
    )
    db.add(inventory)
    if quantity > 0:
        db.add(
            StockMovement(
                product_id=product_id,
                store_id=store_id,
                type=StockMovementType.RECEIPT,
                quantity=quantity,
                reason=reason,
            )
        )
    return inventory


@dataclass(frozen=True)
class Discrepancy:
    """Ligne d'inventaire en désaccord avec le grand livre (sur `on_hand`, sur `reserved`, ou les deux)."""

    product_id: uuid.UUID
    store_id: uuid.UUID
    on_hand: int
    ledger_total: int  # somme des mouvements physiques
    reserved: int = 0
    reserved_total: int = 0  # somme des mouvements `reservation` et `release`


def _ledger_sum(types) -> object:
    return (
        select(
            StockMovement.product_id,
            StockMovement.store_id,
            func.sum(StockMovement.quantity).label("total"),
        )
        .where(StockMovement.type.in_(list(types)))
        .group_by(StockMovement.product_id, StockMovement.store_id)
        .subquery()
    )


def find_discrepancies(db: Session) -> list[Discrepancy]:
    """Réconciliation (A-INV-01) : lignes où `on_hand` diffère de la somme des mouvements physiques, ou
    `reserved` de la somme des réservations et libérations. Une liste vide signifie que tout concorde."""
    physical = _ledger_sum(PHYSICAL_MOVEMENT_TYPES)
    reservations = _ledger_sum(RESERVATION_TYPES)
    physical_total = func.coalesce(physical.c.total, 0)
    reserved_total = func.coalesce(reservations.c.total, 0)
    rows = db.execute(
        select(
            Inventory.product_id,
            Inventory.store_id,
            Inventory.on_hand,
            physical_total,
            Inventory.reserved,
            reserved_total,
        )
        .outerjoin(
            physical,
            (physical.c.product_id == Inventory.product_id) & (physical.c.store_id == Inventory.store_id),
        )
        .outerjoin(
            reservations,
            (reservations.c.product_id == Inventory.product_id)
            & (reservations.c.store_id == Inventory.store_id),
        )
        .where((Inventory.on_hand != physical_total) | (Inventory.reserved != reserved_total))
    ).all()
    return [Discrepancy(*row) for row in rows]


# ---------------------------------------------------------------------------
# Réservations des commandes (A-ORD-04, RA-A-02, défi A-D1)
# ---------------------------------------------------------------------------
def reserve_for_order(
    db: Session, *, order_id: uuid.UUID, store_id: uuid.UUID, lines: list[tuple[uuid.UUID, int]]
) -> None:
    """Réserve le stock d'une commande dans son magasin, TOUT OU RIEN (choix R2). Ne valide pas.

    1. Verrouille les lignes d'inventaire de tous les produits, toujours dans le même ordre (R3).
    2. Refuse une deuxième réservation pour la même commande (409 `already_reserved`, R4), vérifié
       APRÈS les verrous : une réservation concurrente déjà validée est donc vue.
    3. Si un seul produit n'a pas assez de stock disponible (`on_hand − reserved`, RA-A-02), rien n'est
       réservé : 409 `insufficient_stock`.
    4. Sinon, `reserved += quantité` et un mouvement `reservation` (+quantité, lié à la commande).

    Défi A-D1 : avec le verrou, 50 acheteurs simultanés sur 5 unités attendent leur tour; chacun relit
    le stock à jour, et seuls les 5 premiers trouvent une unité disponible.
    """
    wanted: dict[uuid.UUID, int] = {}
    for product_id, quantity in lines:
        if quantity <= 0:
            raise ValidationFailed("invalid_quantity", "La quantité à réserver doit être positive.")
        wanted[product_id] = wanted.get(product_id, 0) + quantity
    if not wanted:
        raise ValidationFailed("empty_reservation", "Aucun article à réserver.")

    product_ids = sorted(wanted)
    rows = inventory_repository.lock_rows(db, store_id, product_ids)
    if inventory_repository.reservations_for_order(db, order_id):
        raise Conflict("already_reserved", "Le stock de cette commande est déjà réservé.")

    short = [
        product_id
        for product_id in product_ids
        if product_id not in rows or rows[product_id].on_hand - rows[product_id].reserved < wanted[product_id]
    ]
    if short:
        raise Conflict(
            "insufficient_stock",
            f"Stock insuffisant dans ce magasin pour {len(short)} article(s) de la commande.",
        )

    for product_id in product_ids:
        row = rows[product_id]
        row.reserved += wanted[product_id]
        row.version += 1
        inventory_repository.add_movement(
            db,
            StockMovement(
                product_id=product_id,
                store_id=store_id,
                type=StockMovementType.RESERVATION,
                quantity=wanted[product_id],
                order_id=order_id,
            ),
        )


def release_for_order(
    db: Session, order_id: uuid.UUID, *, actor_id: uuid.UUID | None = None
) -> list[tuple[uuid.UUID, int]]:
    """Libère tout le stock encore réservé par une commande (expiration, annulation). Ne valide pas.

    Sans réservation en cours, ne fait rien (R4) : rejouer une expiration ou un webhook ne libère pas
    deux fois. Renvoie les (produit, quantité) libérés.
    """
    return _settle_reservations(db, order_id, actor_id=actor_id, sell=False)


def sell_for_order(
    db: Session, order_id: uuid.UUID, *, actor_id: uuid.UUID | None = None
) -> list[tuple[uuid.UUID, int]]:
    """À la cueillette : transforme la réservation en vente (`release` puis `sale`). Ne valide pas.

    `reserved −= q` et `on_hand −= q`. Sans réservation en cours, ne fait rien (R4). Renvoie les
    (produit, quantité) vendus.
    """
    return _settle_reservations(db, order_id, actor_id=actor_id, sell=True)


def _settle_reservations(
    db: Session, order_id: uuid.UUID, *, actor_id: uuid.UUID | None, sell: bool
) -> list[tuple[uuid.UUID, int]]:
    pending = inventory_repository.reservations_for_order(db, order_id)
    if not pending:
        return []
    store_id = pending[0][1]  # une commande est rattachée à un seul magasin (RA-A-01)
    rows = inventory_repository.lock_rows(db, store_id, [product_id for product_id, _, _ in pending])
    # Relu APRÈS les verrous : si une autre transaction vient de libérer ou de vendre cette commande,
    # il ne reste rien et on ne recommence pas (pas de double libération ni de double vente).
    pending = inventory_repository.reservations_for_order(db, order_id)

    settled = []
    for product_id, _, quantity in pending:
        row = rows[product_id]
        row.reserved -= quantity
        inventory_repository.add_movement(
            db,
            StockMovement(
                product_id=product_id,
                store_id=store_id,
                type=StockMovementType.RELEASE,
                quantity=-quantity,
                order_id=order_id,
                actor_id=actor_id,
            ),
        )
        if sell:
            row.on_hand -= quantity
            inventory_repository.add_movement(
                db,
                StockMovement(
                    product_id=product_id,
                    store_id=store_id,
                    type=StockMovementType.SALE,
                    quantity=-quantity,
                    order_id=order_id,
                    actor_id=actor_id,
                ),
            )
        row.version += 1
        settled.append((product_id, quantity))
    return settled
