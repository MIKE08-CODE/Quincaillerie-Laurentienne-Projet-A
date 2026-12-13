"""#182 : annulation client (A-ORD-09), commandes non récupérées (A-PCK-04) et courriels (A-ORD-08)."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest

from app.api.v1.routers.orders import refunder
from app.main import app
from app.models import Inventory, Order, OrderItem, OrderStatus, OrderStatusHistory, UserRole
from app.payments.stripe_client import StripeError
from app.services import email_service, inventory_service
from tests.conftest import auth_header, error_code

ORDERS = "/api/v1/orders"
STAFF_ORDERS = "/api/v1/staff/orders"


@pytest.fixture
def world(db, make_store, make_user, make_product):
    s1, s2 = make_store("Saint-Jérôme"), make_store("Mont-Tremblant")
    drill = make_product("PERC-18V", price_cents=12999)
    inventory_service.create_initial_stock(
        db, product_id=drill.id, store_id=s1.id, quantity=10, reorder_threshold=2, reason="test"
    )
    db.commit()
    alice = make_user(UserRole.CLIENT)
    alice.language = "en"
    db.commit()
    return {
        "s1": s1,
        "drill": drill,
        "alice": alice,
        "bob": make_user(UserRole.CLIENT),
        "clerk1": make_user(UserRole.CLERK, stores=[s1]),
        "manager1": make_user(UserRole.MANAGER, stores=[s1]),
        "manager2": make_user(UserRole.MANAGER, stores=[s2]),
    }


@pytest.fixture
def paid_order(db, world):
    def _make(quantity: int = 2) -> Order:
        order = Order(
            number=f"QL-{uuid.uuid4().hex[:8].upper()}",
            user_id=world["alice"].id,
            store_id=world["s1"].id,
            status=OrderStatus.PAID,
            subtotal_cents=12999 * quantity,
            gst_cents=650 * quantity,
            qst_cents=1297 * quantity,
            total_cents=14946 * quantity,
            stripe_payment_intent_id=f"pi_{uuid.uuid4().hex[:12]}",
        )
        db.add(order)
        db.flush()
        db.add(
            OrderItem(
                order_id=order.id,
                product_id=world["drill"].id,
                quantity=quantity,
                unit_price_cents=12999,
                product_name_snapshot="Perceuse 18 V",
            )
        )
        inventory_service.reserve_for_order(
            db, order_id=order.id, store_id=world["s1"].id, lines=[(world["drill"].id, quantity)]
        )
        db.commit()
        return order

    return _make


class Refunds:
    def __init__(self, fail: bool = False):
        self.calls, self.fail = [], fail

    def __call__(self, intent_id, key):
        if self.fail:
            raise StripeError("indisponible")
        self.calls.append((intent_id, key))
        return {"id": "re_test", "status": "succeeded"}


@pytest.fixture
def refunds():
    fake = Refunds()
    app.dependency_overrides[refunder] = lambda: fake
    yield fake
    app.dependency_overrides.pop(refunder, None)


def reserved(db, world) -> int:
    db.expire_all()
    return db.get(Inventory, (world["drill"].id, world["s1"].id)).reserved


def statuses(db, order) -> list[str]:
    db.expire_all()
    rows = db.query(OrderStatusHistory).filter_by(order_id=order.id).order_by(OrderStatusHistory.created_at)
    return [h.to_status.value for h in rows]


def test_client_cancels_a_paid_order_refund_and_stock_released(client, db, world, paid_order, refunds):
    order = paid_order()
    assert reserved(db, world) == 2
    email_service.outbox.clear()
    response = client.post(f"{ORDERS}/{order.id}/cancel", headers=auth_header(world["alice"]))
    assert response.status_code == 200 and response.json()["status"] == "refunded"
    assert refunds.calls == [(order.stripe_payment_intent_id, f"cancel-{order.id}")]
    assert reserved(db, world) == 0
    assert statuses(db, order)[-2:] == ["cancelled", "refunded"]
    mail = email_service.outbox[-1]
    assert mail.to == world["alice"].email and order.number in mail.subject and "cancelled" in mail.subject
    again = client.post(f"{ORDERS}/{order.id}/cancel", headers=auth_header(world["alice"]))
    assert again.status_code == 409 and len(refunds.calls) == 1


def test_client_cannot_cancel_after_preparation_or_someone_elses_order(
    client, db, world, paid_order, refunds
):
    order = paid_order()
    assert client.post(f"{ORDERS}/{order.id}/cancel", headers=auth_header(world["bob"])).status_code == 404
    client.post(f"{STAFF_ORDERS}/{order.id}/prepare", headers=auth_header(world["clerk1"]))
    late = client.post(f"{ORDERS}/{order.id}/cancel", headers=auth_header(world["alice"]))
    assert late.status_code == 403 and error_code(late) == "transition_not_allowed"
    assert refunds.calls == [] and reserved(db, world) == 2


def test_stripe_failure_leaves_the_order_untouched(client, db, world, paid_order):
    order = paid_order()
    app.dependency_overrides[refunder] = lambda: Refunds(fail=True)
    try:
        response = client.post(f"{ORDERS}/{order.id}/cancel", headers=auth_header(world["alice"]))
    finally:
        app.dependency_overrides.pop(refunder, None)
    assert response.status_code == 503 and error_code(response) == "stripe_unavailable"
    db.expire_all()
    assert db.get(Order, order.id).status == OrderStatus.PAID and reserved(db, world) == 2


def test_ready_email_is_sent_in_the_customer_language(client, world, paid_order):
    order = paid_order()
    h = auth_header(world["clerk1"])
    client.post(f"{STAFF_ORDERS}/{order.id}/prepare", headers=h)
    email_service.outbox.clear()
    assert client.post(f"{STAFF_ORDERS}/{order.id}/ready", headers=h).status_code == 200
    mail = email_service.outbox[-1]
    assert mail.subject == f"Order {order.number} ready for pickup"
    assert "1 × Perceuse 18 V" not in mail.body and "2 × Perceuse 18 V" in mail.body


def make_stale(db, client, world, order, days: int):
    h = auth_header(world["clerk1"])
    client.post(f"{STAFF_ORDERS}/{order.id}/prepare", headers=h)
    client.post(f"{STAFF_ORDERS}/{order.id}/ready", headers=h)
    db.expire_all()
    history = (
        db.query(OrderStatusHistory)
        .filter_by(order_id=order.id, to_status=OrderStatus.READY_FOR_PICKUP)
        .one()
    )
    history.created_at = datetime.now(UTC) - timedelta(days=days)
    db.commit()


def test_stale_orders_are_flagged_and_a_manager_cancels_them(client, db, world, paid_order, refunds):
    stale, recent = paid_order(1), paid_order(1)
    make_stale(db, client, world, stale, days=8)
    make_stale(db, client, world, recent, days=2)

    params = {"store_id": str(world["s1"].id)}
    listed = client.get(f"{STAFF_ORDERS}/stale", headers=auth_header(world["clerk1"]), params=params)
    assert listed.status_code == 200
    assert [(o["number"], o["days_waiting"]) for o in listed.json()] == [(stale.number, 8)]

    url = f"{STAFF_ORDERS}/{stale.id}/cancel"
    assert client.post(url, headers=auth_header(world["clerk1"])).status_code == 403  # commis
    assert client.post(url, headers=auth_header(world["manager2"])).status_code == 403  # autre magasin
    response = client.post(url, headers=auth_header(world["manager1"]))
    assert response.status_code == 200 and response.json()["status"] == "refunded"
    assert reserved(db, world) == 1  # seule la commande récente reste réservée
    assert refunds.calls == [(stale.stripe_payment_intent_id, f"cancel-{stale.id}")]
