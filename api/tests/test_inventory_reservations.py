"""A-ORD-04, RA-A-02 et défi A-D1 — Réservation du stock des commandes (#72).

A-D1 : « 50 paiements simultanés sur 5 unités → exactement 5 réussites ». Ce fichier :
1. DÉMONTRE le problème (mise à jour perdue sans verrou → survente);
2. PROUVE la correction (verrou pessimiste `SELECT … FOR UPDATE`, ADR-001) avec 50 réservations
   simultanées;
3. vérifie les règles validées : tout ou rien (R2), ordre des verrous sans interblocage (R3),
   opérations rejouées sans effet (R4), grand livre réconcilié.
"""

import uuid
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest
from sqlalchemy import select

from app.core.errors import Conflict, ValidationFailed
from app.db.session import SessionLocal
from app.models import Inventory, Order, StockMovement, StockMovementType, UserRole
from app.services import inventory_service

T = StockMovementType


@pytest.fixture
def store(make_store):
    return make_store("Saint-Jérôme")


@pytest.fixture
def stocked(db, make_product, store):
    """Crée un produit avec `quantity` unités en main dans le magasin (mouvement `receipt`)."""

    def _make(sku: str, quantity: int):
        product = make_product(sku)
        inventory_service.create_initial_stock(
            db,
            product_id=product.id,
            store_id=store.id,
            quantity=quantity,
            reorder_threshold=1,
            reason="test",
        )
        db.commit()
        return product

    return _make


@pytest.fixture
def make_order(db, make_user, store):
    owner = make_user(UserRole.CLIENT)

    def _make() -> Order:
        order = Order(
            number=f"QL-{uuid.uuid4().hex[:10].upper()}",
            user_id=owner.id,
            store_id=store.id,
            subtotal_cents=1000,
            gst_cents=50,
            qst_cents=100,
            total_cents=1150,
        )
        db.add(order)
        db.commit()
        return order

    return _make


def inventory(db, product, store) -> Inventory:
    db.expire_all()
    return db.get(Inventory, (product.id, store.id))


def movements(db, order) -> list[tuple[StockMovementType, int]]:
    db.expire_all()
    rows = db.execute(
        select(StockMovement.type, StockMovement.quantity)
        .where(StockMovement.order_id == order.id)
        .order_by(StockMovement.created_at, StockMovement.type)
    )
    return [(t, q) for t, q in rows]


def reserve(db, order, store, *lines):
    inventory_service.reserve_for_order(db, order_id=order.id, store_id=store.id, lines=list(lines))


# ---------------------------------------------------------------------------
# Défi A-D1 : le problème, puis la correction
# ---------------------------------------------------------------------------
def test_problem_lost_update_without_lock_oversells(db, stocked, store):
    """DÉMONSTRATION DU PROBLÈME (A-D1, choix R7) : « lire, puis écrire » sans verrou.

    Deux acheteurs lisent en même temps `reserved = 0` sur 5 unités et réservent 3 chacun. Chaque
    session écrit la valeur qu'elle a calculée : la seconde écrase la première. Résultat : 6 unités
    promises pour 5 en stock, mais `reserved` ne dit que 3. Aucune contrainte SQL ne s'en aperçoit.
    """
    product = stocked("DEMO-1", 5)
    with SessionLocal() as a, SessionLocal() as b:
        row_a = a.get(Inventory, (product.id, store.id))  # lecture SANS verrou
        row_b = b.get(Inventory, (product.id, store.id))
        assert row_a.on_hand - row_a.reserved >= 3  # A croit pouvoir réserver 3 unités
        assert row_b.on_hand - row_b.reserved >= 3  # B aussi
        row_a.reserved = row_a.reserved + 3
        a.commit()
        row_b.reserved = row_b.reserved + 3  # calculé à partir d'une valeur périmée
        b.commit()

    assert inventory(db, product, store).reserved == 3  # une réservation de 3 unités a été PERDUE


def test_fix_same_scenario_with_the_service_refuses_the_second_buyer(db, stocked, store, make_order):
    """CORRECTION : le service verrouille la ligne; le second acheteur relit 2 disponibles et est refusé."""
    product = stocked("DEMO-1", 5)
    reserve(db, make_order(), store, (product.id, 3))
    db.commit()
    with pytest.raises(Conflict) as error:
        reserve(db, make_order(), store, (product.id, 3))
    assert error.value.code == "insufficient_stock"
    db.rollback()
    assert inventory(db, product, store).reserved == 3


def test_a_d1_fifty_concurrent_buyers_for_five_units(db, stocked, store, make_order):
    """PREUVE (A-D1, A-ORD-04) : 50 réservations simultanées sur 5 unités → exactement 5 réussites."""
    product = stocked("DERNIERES-UNITES", 5)
    orders = [make_order().id for _ in range(50)]
    start = Barrier(50)

    def buy(order_id):
        with SessionLocal() as session:
            start.wait()  # les 50 acheteurs partent en même temps
            try:
                inventory_service.reserve_for_order(
                    session, order_id=order_id, store_id=store.id, lines=[(product.id, 1)]
                )
                session.commit()
                return "réussie"
            except Conflict as error:
                session.rollback()
                return error.code

    with ThreadPoolExecutor(max_workers=50) as pool:
        results = list(pool.map(buy, orders))

    assert results.count("réussie") == 5
    assert results.count("insufficient_stock") == 45
    row = inventory(db, product, store)
    assert (row.on_hand, row.reserved) == (5, 5)  # aucune survente
    assert inventory_service.find_discrepancies(db) == []


# ---------------------------------------------------------------------------
# Réserver
# ---------------------------------------------------------------------------
def test_reserve_updates_reserved_and_ledger(db, stocked, store, make_order):
    product = stocked("PERC-18V", 10)
    order = make_order()
    reserve(db, order, store, (product.id, 3))
    db.commit()

    row = inventory(db, product, store)
    assert (row.on_hand, row.reserved) == (10, 3)  # le stock en main ne change pas
    assert movements(db, order) == [(T.RESERVATION, 3)]
    assert inventory_service.find_discrepancies(db) == []


def test_available_quantity_excludes_reserved_units(db, stocked, store, make_order):
    """RA-A-02 : disponible = en main − réservé."""
    product = stocked("PERC-18V", 5)
    reserve(db, make_order(), store, (product.id, 4))
    db.commit()
    reserve(db, make_order(), store, (product.id, 1))  # la dernière unité
    db.commit()
    with pytest.raises(Conflict):
        reserve(db, make_order(), store, (product.id, 1))


def test_reservation_is_all_or_nothing(db, stocked, store, make_order):
    """R2 : un seul produit en rupture → rien n'est réservé."""
    drill, saw = stocked("PERC-18V", 10), stocked("SCIE-001", 1)
    order = make_order()
    with pytest.raises(Conflict) as error:
        reserve(db, order, store, (drill.id, 2), (saw.id, 2))
    assert error.value.code == "insufficient_stock"
    db.rollback()

    assert inventory(db, drill, store).reserved == 0
    assert inventory(db, saw, store).reserved == 0
    assert movements(db, order) == []


def test_product_not_stocked_in_this_store_is_refused(db, make_product, store, make_order):
    product = make_product("ABSENT-1")  # aucune ligne d'inventaire dans ce magasin
    with pytest.raises(Conflict) as error:
        reserve(db, make_order(), store, (product.id, 1))
    assert error.value.code == "insufficient_stock"


def test_same_order_cannot_be_reserved_twice(db, stocked, store, make_order):
    """R4 : un appel rejoué ne double pas la réservation."""
    product = stocked("PERC-18V", 10)
    order = make_order()
    reserve(db, order, store, (product.id, 2))
    db.commit()
    with pytest.raises(Conflict) as error:
        reserve(db, order, store, (product.id, 2))
    assert error.value.code == "already_reserved"
    db.rollback()
    assert inventory(db, product, store).reserved == 2


@pytest.mark.parametrize(("lines", "code"), [([], "empty_reservation"), ([(None, 0)], "invalid_quantity")])
def test_invalid_reservations(db, stocked, store, make_order, lines, code):
    product = stocked("PERC-18V", 10)
    lines = [(product.id, q) for _, q in lines]
    with pytest.raises(ValidationFailed) as error:
        inventory_service.reserve_for_order(db, order_id=make_order().id, store_id=store.id, lines=lines)
    assert error.value.code == code


def test_duplicate_lines_are_added_together(db, stocked, store, make_order):
    product = stocked("PERC-18V", 10)
    reserve(db, make_order(), store, (product.id, 2), (product.id, 3))
    db.commit()
    assert inventory(db, product, store).reserved == 5


def test_no_deadlock_when_orders_lock_products_in_opposite_order(db, stocked, store, make_order):
    """R3 : verrous toujours pris dans le même ordre → deux commandes [A, B] et [B, A] simultanées passent."""
    a, b = stocked("PROD-A", 100), stocked("PROD-B", 100)
    pairs = [(make_order().id, [(a.id, 1), (b.id, 1)]) for _ in range(10)]
    pairs += [(make_order().id, [(b.id, 1), (a.id, 1)]) for _ in range(10)]
    start = Barrier(len(pairs))

    def buy(args):
        order_id, lines = args
        with SessionLocal() as session:
            start.wait()
            inventory_service.reserve_for_order(session, order_id=order_id, store_id=store.id, lines=lines)
            session.commit()
            return True

    with ThreadPoolExecutor(max_workers=len(pairs)) as pool:
        assert all(pool.map(buy, pairs))
    assert inventory(db, a, store).reserved == 20
    assert inventory(db, b, store).reserved == 20


# ---------------------------------------------------------------------------
# Libérer et vendre
# ---------------------------------------------------------------------------
def test_release_returns_units_and_is_idempotent(db, stocked, store, make_order):
    product = stocked("PERC-18V", 5)
    order = make_order()
    reserve(db, order, store, (product.id, 3))
    db.commit()

    assert inventory_service.release_for_order(db, order.id) == [(product.id, 3)]
    db.commit()
    assert inventory_service.release_for_order(db, order.id) == []  # rejoué : aucun effet (R4)
    db.commit()

    row = inventory(db, product, store)
    assert (row.on_hand, row.reserved) == (5, 0)
    assert movements(db, order) == [(T.RESERVATION, 3), (T.RELEASE, -3)]
    assert inventory_service.find_discrepancies(db) == []


def test_released_units_can_be_bought_again(db, stocked, store, make_order):
    product = stocked("PERC-18V", 1)
    first = make_order()
    reserve(db, first, store, (product.id, 1))
    db.commit()
    inventory_service.release_for_order(db, first.id)  # p. ex. expiration après 15 min
    db.commit()
    reserve(db, make_order(), store, (product.id, 1))
    db.commit()
    assert inventory(db, product, store).reserved == 1


def test_sell_converts_reservation_into_sale(db, stocked, store, make_order):
    """À la cueillette : `release` puis `sale`; le stock en main baisse, la réservation disparaît."""
    product = stocked("PERC-18V", 5)
    order = make_order()
    reserve(db, order, store, (product.id, 2))
    db.commit()

    assert inventory_service.sell_for_order(db, order.id) == [(product.id, 2)]
    db.commit()
    assert inventory_service.sell_for_order(db, order.id) == []  # rejoué : aucun effet
    assert inventory_service.release_for_order(db, order.id) == []  # plus rien à libérer
    db.commit()

    row = inventory(db, product, store)
    assert (row.on_hand, row.reserved) == (3, 0)
    assert sorted(movements(db, order)) == sorted([(T.RESERVATION, 2), (T.RELEASE, -2), (T.SALE, -2)])
    assert inventory_service.find_discrepancies(db) == []


def test_concurrent_releases_release_only_once(db, stocked, store, make_order):
    """R4 : expiration et annulation simultanées → une seule libération."""
    product = stocked("PERC-18V", 5)
    order = make_order()
    reserve(db, order, store, (product.id, 4))
    db.commit()
    start = Barrier(2)

    def release(_):
        with SessionLocal() as session:
            start.wait()
            released = inventory_service.release_for_order(session, order.id)
            session.commit()
            return released

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(release, range(2)))

    assert sorted(len(r) for r in results) == [0, 1]
    assert inventory(db, product, store).reserved == 0
    assert inventory_service.find_discrepancies(db) == []


# ---------------------------------------------------------------------------
# Réconciliation et règles existantes
# ---------------------------------------------------------------------------
def test_reconciliation_detects_a_manual_change_of_reserved(db, stocked, store, make_order):
    product = stocked("PERC-18V", 5)
    reserve(db, make_order(), store, (product.id, 2))
    db.commit()
    inventory(db, product, store).reserved = 4  # modification hors du grand livre
    db.commit()

    [discrepancy] = inventory_service.find_discrepancies(db)
    assert (discrepancy.reserved, discrepancy.reserved_total) == (4, 2)


@pytest.mark.parametrize("movement_type", [T.RESERVATION, T.RELEASE])
def test_record_movement_still_refuses_reservation_types(db, stocked, store, movement_type):
    """Les réservations passent par reserve/release/sell_for_order, jamais par record_movement."""
    product = stocked("PERC-18V", 5)
    with pytest.raises(ValidationFailed) as error:
        inventory_service.record_movement(
            db, product_id=product.id, store_id=store.id, type=movement_type, quantity=1
        )
    assert error.value.code == "movement_type_not_supported"
