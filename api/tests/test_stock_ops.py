"""Opérations de stock L3 (#181) : A-INV-03 (ajustements), A-INV-04 (stock faible CSV),
A-INV-06 (retours) et A-INV-07 (transferts). Le grand livre reste rapproché après chaque opération."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest

from app.api.v1.routers.checkout import stripe_client
from app.main import app
from app.models import (
    Inventory,
    Order,
    OrderItem,
    OrderStatus,
    OrderStatusHistory,
    StockMovement,
    StockMovementType,
    UserRole,
)
from app.services import inventory_service
from tests.conftest import auth_header, error_code

BASE = "/api/v1/staff"
ADJ = f"{BASE}/inventory/adjustments"
TRANSFERS = f"{BASE}/inventory/transfers"
CSV = f"{BASE}/inventory/low-stock.csv"
RETURNS = f"{BASE}/returns"


@pytest.fixture
def stores(make_store):
    return make_store("Saint-Jérôme"), make_store("Mont-Tremblant")


@pytest.fixture
def staff(make_user, stores):
    s1, s2 = stores
    return {
        "clerk1": make_user(UserRole.CLERK, stores=[s1]),
        "manager1": make_user(UserRole.MANAGER, stores=[s1]),
        "manager2": make_user(UserRole.MANAGER, stores=[s2]),
        "clerk2": make_user(UserRole.CLERK, stores=[s2]),
        "client": make_user(UserRole.CLIENT),
    }


@pytest.fixture
def stock(db, make_product, stores):
    def _make(sku: str, quantity: int, *, store=None, threshold: int = 3, price: int = 1000):
        product = make_product(sku, price_cents=price)
        inventory_service.create_initial_stock(
            db,
            product_id=product.id,
            store_id=(store or stores[0]).id,
            quantity=quantity,
            reorder_threshold=threshold,
            reason="amorçage",
        )
        db.commit()
        return product

    return _make


class FakeRefunds:
    def __init__(self):
        self.calls = []

    def refund(self, intent_id, *, idempotency_key, amount_cents=None):
        self.calls.append((intent_id, amount_cents, idempotency_key))
        return {"id": f"re_{len(self.calls)}"}


@pytest.fixture
def refunds():
    fake = FakeRefunds()
    app.dependency_overrides[stripe_client] = lambda: fake
    yield fake
    app.dependency_overrides.pop(stripe_client, None)


def on_hand(db, product, store) -> int:
    db.expire_all()
    row = db.get(Inventory, (product.id, store.id))
    return row.on_hand if row else 0


def consistent(db) -> bool:
    return all(d.on_hand == d.ledger_total for d in inventory_service.find_discrepancies(db))


def adjust(client, user, store, product, quantity, reason="damage", note="Boîte écrasée"):
    body = {
        "store_id": str(store.id),
        "product_id": str(product.id),
        "quantity": quantity,
        "reason": reason,
        "note": note,
    }
    return client.post(ADJ, headers=auth_header(user), json=body)


# ---------------------------------------------------------------------------
# A-INV-03 : ajustements
# ---------------------------------------------------------------------------
def test_small_adjustment_by_a_clerk_is_applied_with_its_reason(client, db, staff, stores, stock):
    product = stock("VIS-100", 10)
    response = adjust(client, staff["clerk1"], stores[0], product, -2)
    assert response.status_code == 201
    body = response.json()
    assert body["status"] == "applied" and body["requires_approval"] is False
    assert on_hand(db, product, stores[0]) == 8
    movement = db.query(StockMovement).filter_by(type=StockMovementType.ADJUSTMENT).one()
    assert movement.quantity == -2 and movement.reason == "Bris : Boîte écrasée"
    assert movement.actor_id == staff["clerk1"].id
    assert consistent(db)


@pytest.mark.parametrize(("quantity", "price"), [(-21, 100), (-3, 20_000)])
def test_large_adjustment_by_a_clerk_waits_for_a_manager(client, db, staff, stores, stock, quantity, price):
    product = stock("PERC-18V", 50, price=price)
    response = adjust(client, staff["clerk1"], stores[0], product, quantity, reason="loss")
    assert response.status_code == 201 and response.json()["status"] == "pending"
    assert on_hand(db, product, stores[0]) == 50

    pending = client.get(
        ADJ,
        headers=auth_header(staff["manager1"]),
        params={"store_id": str(stores[0].id), "status": "pending"},
    ).json()
    assert pending["total"] == 1
    adjustment_id = pending["items"][0]["id"]

    assert (
        client.post(f"{ADJ}/{adjustment_id}/approve", headers=auth_header(staff["clerk1"])).status_code == 403
    )
    assert (
        client.post(f"{ADJ}/{adjustment_id}/approve", headers=auth_header(staff["manager2"])).status_code
        == 403
    )
    approved = client.post(f"{ADJ}/{adjustment_id}/approve", headers=auth_header(staff["manager1"]))
    assert approved.status_code == 200 and approved.json()["status"] == "applied"
    assert approved.json()["decided_by"] == str(staff["manager1"].id)
    assert on_hand(db, product, stores[0]) == 50 + quantity
    again = client.post(f"{ADJ}/{adjustment_id}/reject", headers=auth_header(staff["manager1"]))
    assert again.status_code == 409 and error_code(again) == "already_decided"
    assert consistent(db)


def test_manager_adjustment_over_threshold_applies_and_rejection_leaves_stock(
    client, db, staff, stores, stock
):
    product = stock("SCIE-001", 40)
    assert adjust(client, staff["manager1"], stores[0], product, -25).json()["status"] == "applied"
    assert on_hand(db, product, stores[0]) == 15
    pending = adjust(client, staff["clerk1"], stores[0], product, 30, reason="count_correction").json()
    rejected = client.post(f"{ADJ}/{pending['id']}/reject", headers=auth_header(staff["manager1"]))
    assert rejected.json()["status"] == "rejected" and on_hand(db, product, stores[0]) == 15


def test_adjustment_rules(client, staff, stores, stock):
    product = stock("VIS-200", 2)
    assert adjust(client, staff["clerk1"], stores[0], product, 0).status_code == 422
    assert adjust(client, staff["clerk1"], stores[0], product, -1, note="  ").status_code == 422
    assert adjust(client, staff["clerk1"], stores[0], product, -1, reason="vol").status_code == 422
    too_much = adjust(client, staff["clerk1"], stores[0], product, -3)
    assert too_much.status_code == 422 and error_code(too_much) == "insufficient_stock"
    assert adjust(client, staff["clerk2"], stores[0], product, -1).status_code == 403  # A-D4
    assert adjust(client, staff["client"], stores[0], product, -1).status_code == 403


# ---------------------------------------------------------------------------
# A-INV-04 : stock faible exportable en CSV
# ---------------------------------------------------------------------------
def test_low_stock_csv_lists_items_at_or_below_threshold(client, staff, stores, stock):
    stock("AAA-OK", 10)
    stock("BBB-LOW", 2)
    stock("CCC-OUT", 0)
    stock("=CMD", 1)
    response = client.get(CSV, headers=auth_header(staff["clerk1"]), params={"store_id": str(stores[0].id)})
    assert response.status_code == 200 and response.headers["content-type"].startswith("text/csv")
    assert "attachment" in response.headers["content-disposition"]
    lines = response.content.decode("utf-8-sig").splitlines()
    assert lines[0].startswith("sku;nom;en_main")
    skus = [line.split(";")[0] for line in lines[1:]]
    assert sorted(skus) == ["'=CMD", "BBB-LOW", "CCC-OUT"]  # formule neutralisée, article en stock absent
    assert (
        client.get(
            CSV, headers=auth_header(staff["clerk2"]), params={"store_id": str(stores[0].id)}
        ).status_code
        == 403
    )


# ---------------------------------------------------------------------------
# A-INV-07 : transferts entre magasins
# ---------------------------------------------------------------------------
def request_transfer(client, user, source, destination, product, quantity):
    body = {
        "from_store_id": str(source.id),
        "to_store_id": str(destination.id),
        "product_id": str(product.id),
        "quantity": quantity,
    }
    return client.post(TRANSFERS, headers=auth_header(user), json=body)


def test_transfer_is_requested_by_destination_and_confirmed_by_source(client, db, staff, stores, stock):
    s1, s2 = stores
    product = stock("PERC-18V", 10)
    assert (
        request_transfer(client, staff["manager1"], s1, s2, product, 4).status_code == 403
    )  # pas son magasin
    assert request_transfer(client, staff["clerk2"], s1, s2, product, 4).status_code == 403  # commis
    created = request_transfer(client, staff["manager2"], s1, s2, product, 4)
    assert created.status_code == 201 and created.json()["status"] == "pending"
    transfer_id = created.json()["id"]

    listed = client.get(TRANSFERS, headers=auth_header(staff["manager1"]), params={"store_id": str(s1.id)})
    assert listed.json()["total"] == 1
    assert (
        client.post(f"{TRANSFERS}/{transfer_id}/confirm", headers=auth_header(staff["manager2"])).status_code
        == 403
    )
    confirmed = client.post(f"{TRANSFERS}/{transfer_id}/confirm", headers=auth_header(staff["manager1"]))
    assert confirmed.status_code == 200 and confirmed.json()["status"] == "applied"
    assert (on_hand(db, product, s1), on_hand(db, product, s2)) == (6, 4)
    types = sorted(
        (m.type.value, m.quantity)
        for m in db.query(StockMovement).filter(StockMovement.reason.like("Transfert%"))
    )
    assert types == [("transfer_in", 4), ("transfer_out", -4)]
    assert (
        client.post(f"{TRANSFERS}/{transfer_id}/cancel", headers=auth_header(staff["manager2"])).status_code
        == 409
    )
    assert consistent(db)


def test_transfer_without_enough_stock_is_refused_and_can_be_cancelled(client, db, staff, stores, stock):
    s1, s2 = stores
    product = stock("SCIE-001", 2)
    transfer_id = request_transfer(client, staff["manager2"], s1, s2, product, 5).json()["id"]
    refused = client.post(f"{TRANSFERS}/{transfer_id}/confirm", headers=auth_header(staff["manager1"]))
    assert refused.status_code == 422 and error_code(refused) == "insufficient_stock"
    assert on_hand(db, product, s1) == 2
    cancelled = client.post(f"{TRANSFERS}/{transfer_id}/cancel", headers=auth_header(staff["manager2"]))
    assert cancelled.json()["status"] == "cancelled"
    assert request_transfer(client, staff["manager2"], s2, s2, product, 1).status_code == 422


# ---------------------------------------------------------------------------
# A-INV-06 : retours
# ---------------------------------------------------------------------------
@pytest.fixture
def picked_up(db, make_user, stores, stock):
    """Commande cueillie au magasin 1 : 2 × VIS (10 $) et 1 × PERC (100 $), total 126,47 $ taxes comprises."""

    def _make(days_ago: int = 3):
        vis, perc = stock(f"VIS-{uuid.uuid4().hex[:4]}", 5), stock(f"PERC-{uuid.uuid4().hex[:4]}", 5)
        order = Order(
            number=f"QL-{uuid.uuid4().hex[:8].upper()}",
            user_id=make_user(UserRole.CLIENT).id,
            store_id=stores[0].id,
            status=OrderStatus.PICKED_UP,
            subtotal_cents=11000,
            gst_cents=550,
            qst_cents=1097,
            total_cents=12647,
            stripe_payment_intent_id=f"pi_{uuid.uuid4().hex[:10]}",
        )
        db.add(order)
        db.flush()
        db.add_all(
            [
                OrderItem(
                    order_id=order.id,
                    product_id=vis.id,
                    quantity=2,
                    unit_price_cents=1000,
                    product_name_snapshot="Vis",
                ),
                OrderItem(
                    order_id=order.id,
                    product_id=perc.id,
                    quantity=1,
                    unit_price_cents=9000,
                    product_name_snapshot="Perceuse",
                ),
                OrderStatusHistory(
                    order_id=order.id,
                    from_status=OrderStatus.READY_FOR_PICKUP,
                    to_status=OrderStatus.PICKED_UP,
                    created_at=datetime.now(UTC) - timedelta(days=days_ago),
                ),
            ]
        )
        db.commit()
        return order, vis, perc

    return _make


def post_return(client, user, store, order, lines):
    body = {
        "store_id": str(store.id),
        "order_number": order.number.lower(),
        "reason": "Article non utilisé",
        "lines": [{"product_id": str(p.id), "quantity": q, "resellable": r} for p, q, r in lines],
    }
    return client.post(RETURNS, headers=auth_header(user), json=body)


def test_return_restocks_resellable_items_and_refunds_pro_rata(client, db, staff, stores, picked_up, refunds):
    order, vis, perc = picked_up()
    response = post_return(client, staff["clerk1"], stores[0], order, [(vis, 1, True), (perc, 1, False)])
    assert response.status_code == 201
    body = response.json()
    # 1 000 + 9 000 sur 11 000 de sous-total → 10/11 de 12 647 = 11 497 (taxes comprises).
    assert body["refund_cents"] == 1150 + 10348 and body["refunded"] is True
    assert refunds.calls == [(order.stripe_payment_intent_id, 11498, f"return-{body['id']}")]
    assert on_hand(db, vis, stores[0]) == 6  # revendable : remis en stock
    assert on_hand(db, perc, stores[0]) == 5  # non revendable : stock inchangé
    assert consistent(db)

    again = post_return(client, staff["clerk1"], stores[0], order, [(perc, 1, True)])
    assert again.status_code == 422 and error_code(again) == "return_quantity_exceeded"
    last = post_return(client, staff["clerk1"], stores[0], order, [(vis, 1, True)])
    assert last.status_code == 201
    total_refunded = body["refund_cents"] + last.json()["refund_cents"]
    assert total_refunded <= order.total_cents


def test_return_rules(client, db, staff, stores, picked_up, refunds, make_product):
    old, vis, _ = picked_up(days_ago=31)
    expired = post_return(client, staff["clerk1"], stores[0], old, [(vis, 1, True)])
    assert expired.status_code == 422 and error_code(expired) == "return_window_expired"

    order, vis, _ = picked_up()
    other = post_return(client, staff["clerk2"], stores[1], order, [(vis, 1, True)])
    assert other.status_code == 404 and error_code(other) == "order_not_found"  # autre magasin (A-D4)
    stranger = make_product("AUTRE-1")
    foreign = post_return(client, staff["clerk1"], stores[0], order, [(stranger, 1, True)])
    assert error_code(foreign) == "product_not_in_order"

    order.status = OrderStatus.READY_FOR_PICKUP
    db.commit()
    not_picked = post_return(client, staff["clerk1"], stores[0], order, [(vis, 1, True)])
    assert error_code(not_picked) == "order_not_picked_up"
    assert refunds.calls == []
