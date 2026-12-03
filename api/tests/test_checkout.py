"""POST /checkout et expiration des réservations (#73 partie 2; A-ORD-03, A-ORD-04, A-ORD-05; A-D1, A-D2).

Stripe est SIMULÉ (aucun appel réseau, aucune clé). Le test A-D1 envoie 50 requêtes HTTP SIMULTANÉES à
l'application (TestClient, une connexion PostgreSQL réelle par requête) : c'est le test de charge exigé par
le défi, exécuté contre la base de test isolée — jamais contre la production.
"""

import json
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from threading import Barrier
from time import monotonic, sleep
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import func, select

from app import main as app_main
from app.api.v1.routers.checkout import stripe_client
from app.core.rate_limit import limiter
from app.main import app
from app.models import CartItem, Inventory, Order, OrderStatus, Promotion, StockMovement, UserRole
from app.payments.stripe_client import PaymentIntent, StripeError
from app.services import checkout_service, inventory_service, payment_service
from tests.conftest import auth_header, error_code

CHECKOUT = "/api/v1/checkout"
CART = "/api/v1/cart"


class FakeStripe:
    """Client Stripe simulé : enregistre les appels; `fail_create` / `fail_cancel` simulent une panne."""

    def __init__(self) -> None:
        self.created: list[tuple[int, str]] = []
        self.cancelled: list[str] = []
        self.fail_create = False
        self.fail_cancel = False

    def create_payment_intent(
        self, *, amount_cents: int, order_id: str, idempotency_key: str
    ) -> PaymentIntent:
        if self.fail_create:
            raise StripeError("Stripe est injoignable.")
        self.created.append((amount_cents, idempotency_key))
        return PaymentIntent(
            id=f"pi_{order_id.replace('-', '')[:20]}", client_secret=f"pi_secret_{order_id[:8]}"
        )

    def cancel_payment_intent(self, payment_intent_id: str, *, idempotency_key: str) -> dict:
        if self.fail_cancel:
            raise StripeError("Stripe a répondu 400.")
        self.cancelled.append(payment_intent_id)
        return {"status": "canceled"}

    def refund(self, payment_intent_id: str, *, idempotency_key: str) -> dict:
        return {"id": "re_test"}


@pytest.fixture
def stripe():
    fake = FakeStripe()
    app.dependency_overrides[stripe_client] = lambda: fake
    yield fake
    app.dependency_overrides.pop(stripe_client, None)


@pytest.fixture
def shop(db, make_store, make_product):
    store = make_store("Saint-Jérôme")

    def stocked(sku: str, quantity: int, price_cents: int = 10000):
        product = make_product(sku, price_cents=price_cents)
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

    return store, stocked


def fill_cart(client, user, store, *lines):
    headers = auth_header(user)
    assert client.put(CART, headers=headers, json={"store_id": str(store.id)}).status_code == 200
    for product, quantity in lines:
        response = client.post(
            f"{CART}/items", headers=headers, json={"product_id": str(product.id), "quantity": quantity}
        )
        assert response.status_code == 200, response.text
    return headers


def stock(db, product, store) -> tuple[int, int]:
    db.expire_all()
    row = db.get(Inventory, (product.id, store.id))
    return row.on_hand, row.reserved


# ---------------------------------------------------------------------------
# Parcours normal, prix calculés par le serveur (A-ORD-03, A-D2)
# ---------------------------------------------------------------------------
def test_checkout_reserves_stock_and_returns_server_computed_totals(client, db, make_user, shop, stripe):
    store, stocked = shop
    drill, saw = stocked("PERC-18V", 5, 12999), stocked("SCIE-001", 5, 450)
    alice = make_user(UserRole.CLIENT)
    headers = fill_cart(client, alice, store, (drill, 2), (saw, 3))

    response = client.post(CHECKOUT, headers=headers)
    assert response.status_code == 201, response.text
    body = response.json()
    assert (body["subtotal_cents"], body["gst_cents"], body["qst_cents"]) == (27348, 1367, 2728)
    assert body["total_cents"] == 27348 + 1367 + 2728 and body["client_secret"].startswith("pi_secret_")
    order = db.get(Order, body["order_id"])
    assert order.status == OrderStatus.PENDING_PAYMENT and order.stripe_payment_intent_id
    assert stock(db, drill, store) == (5, 2) and stock(db, saw, store) == (5, 3)
    assert stripe.created == [(body["total_cents"], f"checkout-{order.id}")]
    expires = datetime.fromisoformat(body["expires_at"])
    assert timedelta(minutes=14) < expires - order.created_at <= timedelta(minutes=15)


def test_checkout_applies_best_active_promotion_before_taxes(client, db, make_user, shop, stripe):
    store, stocked = shop
    product = stocked("PRODUIT-PROMO", 5, price_cents=10000)
    now = datetime.now(UTC)
    db.add_all(
        [
            Promotion(
                product_id=product.id,
                percent_bps=1000,
                starts_at=now - timedelta(hours=2),
                ends_at=now + timedelta(hours=1),
            ),
            Promotion(
                product_id=product.id,
                discount_cents=800,
                starts_at=now - timedelta(hours=2),
                ends_at=now + timedelta(hours=1),
            ),
            Promotion(
                product_id=product.id,
                discount_cents=5000,
                starts_at=now - timedelta(hours=2),
                ends_at=now - timedelta(hours=1),
            ),
        ]
    )
    db.commit()
    headers = fill_cart(client, make_user(UserRole.CLIENT), store, (product, 1))
    response = client.post(CHECKOUT, headers=headers)
    assert response.status_code == 201
    amounts = response.json()
    assert amounts["subtotal_cents"] == 10000
    assert amounts["discount_cents"] == 1000
    assert amounts["gst_cents"] == 450
    assert amounts["qst_cents"] == 898
    assert amounts["total_cents"] == 10348
    assert stripe.created[0][0] == 10348


def test_a_d2_forged_price_in_the_request_is_ignored(client, db, make_user, shop, stripe):
    store, stocked = shop
    drill = stocked("PERC-18V", 5, 12999)
    headers = fill_cart(client, make_user(UserRole.CLIENT), store, (drill, 1))
    # Requête forgée : le client envoie un prix et un total de 1 cent; le serveur n'en tient aucun compte.
    forged = client.post(
        CHECKOUT,
        headers={**headers, "Content-Type": "application/json"},
        content=json.dumps({"total_cents": 1, "items": [{"price_cents": 1}]}),
    )
    assert forged.status_code == 201
    assert (
        forged.json()["subtotal_cents"] == 12999 and forged.json()["total_cents"] == 14946
    )  # 12999 + 650 + 1297


def test_price_changed_after_adding_to_cart_uses_the_current_database_price(
    client, db, make_user, shop, stripe
):
    store, stocked = shop
    drill = stocked("PERC-18V", 5, 12999)
    headers = fill_cart(client, make_user(UserRole.CLIENT), store, (drill, 1))
    drill.price_cents = 9999
    db.commit()
    assert client.post(CHECKOUT, headers=headers).json()["subtotal_cents"] == 9999


# ---------------------------------------------------------------------------
# Refus
# ---------------------------------------------------------------------------
def test_empty_cart_no_store_and_inactive_product_are_refused(client, db, make_user, shop, stripe):
    store, stocked = shop
    alice = make_user(UserRole.CLIENT)
    response = client.post(CHECKOUT, headers=auth_header(alice))
    assert response.status_code == 422 and error_code(response) == "empty_cart"

    drill = stocked("PERC-18V", 5)
    headers = auth_header(alice)
    client.post(f"{CART}/items", headers=headers, json={"product_id": str(drill.id), "quantity": 1})
    response = client.post(CHECKOUT, headers=headers)
    assert response.status_code == 422 and error_code(response) == "store_required"

    client.put(CART, headers=headers, json={"store_id": str(store.id)})
    drill.is_active = False
    db.commit()
    response = client.post(CHECKOUT, headers=headers)
    assert response.status_code == 422 and error_code(response) == "product_inactive"
    assert db.scalar(select(func.count()).select_from(Order)) == 0


def test_unverified_email_staff_and_anonymous_are_refused(client, make_user, stripe):
    assert client.post(CHECKOUT).status_code == 401
    unverified = client.post(CHECKOUT, headers=auth_header(make_user(UserRole.CLIENT, verified=False)))
    assert unverified.status_code == 403 and error_code(unverified) == "email_not_verified"
    staff = client.post(CHECKOUT, headers=auth_header(make_user(UserRole.MANAGER)))
    assert staff.status_code == 403


def test_payments_disabled_gives_503(client, make_user):
    response = client.post(CHECKOUT, headers=auth_header(make_user(UserRole.CLIENT)))
    assert response.status_code == 503 and error_code(response) == "payments_unavailable"


def test_insufficient_stock_reserves_nothing(client, db, make_user, shop, stripe):
    store, stocked = shop
    drill, saw = stocked("PERC-18V", 5), stocked("SCIE-001", 1)
    headers = fill_cart(client, make_user(UserRole.CLIENT), store, (drill, 2), (saw, 1))
    db.get(Inventory, (saw.id, store.id)).reserved = 1  # la dernière scie est déjà réservée par un autre
    db.commit()
    response = client.post(CHECKOUT, headers=headers)
    assert response.status_code == 409 and error_code(response) == "insufficient_stock"
    assert stock(db, drill, store) == (5, 0)  # tout ou rien
    assert db.scalar(select(func.count()).select_from(Order)) == 0 and stripe.created == []


# ---------------------------------------------------------------------------
# Commande précédente, panne de Stripe
# ---------------------------------------------------------------------------
def test_new_checkout_cancels_the_previous_pending_order(client, db, make_user, shop, stripe):
    store, stocked = shop
    drill = stocked("PERC-18V", 5)
    headers = fill_cart(client, make_user(UserRole.CLIENT), store, (drill, 2))
    first = client.post(CHECKOUT, headers=headers).json()
    assert (
        client.post(
            f"{CART}/items", headers=headers, json={"product_id": str(drill.id), "quantity": 1}
        ).status_code
        == 200
    )
    second = client.post(CHECKOUT, headers=headers).json()
    db.expire_all()
    assert db.get(Order, first["order_id"]).status == OrderStatus.CANCELLED
    assert db.get(Order, second["order_id"]).status == OrderStatus.PENDING_PAYMENT
    assert stock(db, drill, store) == (5, 3)  # une seule réservation en cours
    assert len(stripe.cancelled) == 1


def test_failed_replacement_keeps_previous_stripe_intent(client, db, make_user, shop, stripe):
    store, stocked = shop
    product = stocked("PERC-18V", 2)
    headers = fill_cart(client, make_user(UserRole.CLIENT), store, (product, 2))
    first = client.post(CHECKOUT, headers=headers).json()
    assert (
        client.post(
            f"{CART}/items", headers=headers, json={"product_id": str(product.id), "quantity": 1}
        ).status_code
        == 200
    )

    response = client.post(CHECKOUT, headers=headers)

    assert response.status_code == 409
    assert error_code(response) == "insufficient_stock"
    assert stripe.cancelled == []
    db.expire_all()
    assert db.get(Order, first["order_id"]).status == OrderStatus.PENDING_PAYMENT
    assert stock(db, product, store) == (2, 2)


def test_concurrent_retries_share_one_order(client, db, make_user, shop, stripe):
    store, stocked = shop
    product = stocked("PERC-18V", 5)
    headers = fill_cart(client, make_user(UserRole.CLIENT), store, (product, 2))
    headers["Idempotency-Key"] = str(uuid4())
    barrier = Barrier(2)

    def post():
        with TestClient(app) as concurrent_client:
            barrier.wait(timeout=10)
            return concurrent_client.post(CHECKOUT, headers=headers)

    with ThreadPoolExecutor(max_workers=2) as pool:
        first = pool.submit(post)
        second = pool.submit(post)
        responses = [first.result(timeout=20), second.result(timeout=20)]

    assert [response.status_code for response in responses] == [201, 201]
    assert responses[0].json() == responses[1].json()
    assert db.scalar(select(func.count()).select_from(Order)) == 1
    assert stock(db, product, store) == (5, 2)
    assert len({key for _, key in stripe.created}) == 1


def test_webhook_preserves_a_line_changed_after_checkout(client, db, make_user, shop, stripe):
    store, stocked = shop
    changed = stocked("PRODUIT-MODIFIE", 5)
    unchanged = stocked("PRODUIT-INCHANGE", 5)
    headers = fill_cart(client, make_user(UserRole.CLIENT), store, (changed, 1), (unchanged, 1))
    body = client.post(CHECKOUT, headers=headers).json()
    order = db.get(Order, body["order_id"])
    assert (
        client.post(
            f"{CART}/items", headers=headers, json={"product_id": str(changed.id), "quantity": 1}
        ).status_code
        == 200
    )

    result = payment_service.handle_event(
        db,
        {
            "id": "evt_paid_modified_cart",
            "type": "payment_intent.succeeded",
            "data": {
                "object": {
                    "id": order.stripe_payment_intent_id,
                    "amount_received": order.total_cents,
                    "currency": "cad",
                }
            },
        },
        None,
    )
    assert result == "paid"
    items = db.scalars(select(CartItem)).all()
    assert [(item.product_id, item.quantity) for item in items] == [(changed.id, 2)]


def test_stripe_failure_releases_the_reservation_immediately(client, db, make_user, shop, stripe):
    store, stocked = shop
    drill = stocked("PERC-18V", 5)
    headers = fill_cart(client, make_user(UserRole.CLIENT), store, (drill, 2))
    stripe.fail_create = True
    response = client.post(CHECKOUT, headers=headers)
    assert response.status_code == 503 and error_code(response) == "payment_unavailable"
    assert stock(db, drill, store) == (5, 0)
    assert db.scalars(select(Order.status)).all() == [OrderStatus.EXPIRED]


# ---------------------------------------------------------------------------
# Expiration après 15 minutes (A-ORD-04, RA-A-02)
# ---------------------------------------------------------------------------
def test_lifespan_releases_expired_reservations_without_checkout(
    client, db, make_user, shop, stripe, monkeypatch
):
    store, stocked = shop
    product = stocked("EXPIRATION-WORKER", 5)
    headers = fill_cart(client, make_user(UserRole.CLIENT), store, (product, 2))
    response = client.post(CHECKOUT, headers=headers)
    assert response.status_code == 201
    order_id = response.json()["order_id"]
    order = db.get(Order, order_id)
    order.created_at = datetime.now(UTC) - timedelta(minutes=16)
    db.commit()

    live_settings = app_main.get_settings().model_copy(
        update={"stripe_secret_key": SecretStr(uuid4().hex), "stripe_webhook_secret": SecretStr(uuid4().hex)}
    )
    monkeypatch.setattr(app_main, "get_settings", lambda: live_settings)
    monkeypatch.setattr(app_main, "StripeClient", lambda _: stripe)
    monkeypatch.setattr(app_main, "CHECKOUT_EXPIRY_INTERVAL", 0.01)

    with TestClient(app, base_url="https://testserver"):
        deadline = monotonic() + 5
        while monotonic() < deadline:
            db.expire_all()
            if db.get(Order, order_id).status == OrderStatus.EXPIRED:
                break
            sleep(0.02)
        assert db.get(Order, order_id).status == OrderStatus.EXPIRED

    assert stock(db, product, store) == (5, 0)
    assert len(stripe.cancelled) == 1
    assert not inventory_service.find_discrepancies(db)


def test_unpaid_order_expires_after_15_minutes_and_releases_stock_once(client, db, make_user, shop, stripe):
    store, stocked = shop
    drill = stocked("PERC-18V", 5)
    headers = fill_cart(client, make_user(UserRole.CLIENT), store, (drill, 3))
    order_id = client.post(CHECKOUT, headers=headers).json()["order_id"]

    assert checkout_service.expire_due(db, stripe, now=datetime.now(UTC) + timedelta(minutes=14)) == 0
    assert checkout_service.expire_due(db, stripe, now=datetime.now(UTC) + timedelta(minutes=16)) == 1
    assert (
        checkout_service.expire_due(db, stripe, now=datetime.now(UTC) + timedelta(minutes=30)) == 0
    )  # rejoué
    db.expire_all()
    assert db.get(Order, order_id).status == OrderStatus.EXPIRED
    assert stock(db, drill, store) == (5, 0)
    releases = db.scalars(
        select(StockMovement).where(StockMovement.order_id == order_id, StockMovement.type == "release")
    ).all()
    assert [m.quantity for m in releases] == [-3]  # libéré une seule fois
    assert len(stripe.cancelled) == 1
    assert inventory_service.find_discrepancies(db) == []


def test_late_payment_before_expiration_pass_is_refunded(client, db, make_user, shop, stripe):
    store, stocked = shop
    product = stocked("PERC-18V", 5)
    headers = fill_cart(client, make_user(UserRole.CLIENT), store, (product, 1))
    body = client.post(CHECKOUT, headers=headers).json()
    order = db.get(Order, body["order_id"])
    payload = {
        "id": "evt_late_checkout",
        "type": "payment_intent.succeeded",
        "created": int((order.created_at + timedelta(minutes=16)).timestamp()),
        "data": {
            "object": {
                "id": order.stripe_payment_intent_id,
                "amount_received": order.total_cents,
                "currency": "cad",
            }
        },
    }

    assert payment_service.handle_event(db, payload, stripe) == "late_payment_refunded"
    assert payment_service.handle_event(db, payload, stripe) == "duplicate"
    assert db.get(Order, order.id).status == OrderStatus.EXPIRED
    assert stock(db, product, store) == (5, 0)
    assert db.scalar(select(func.count()).select_from(CartItem)) == 1


def test_order_already_paid_at_stripe_is_not_expired(client, db, make_user, shop, stripe):
    store, stocked = shop
    drill = stocked("PERC-18V", 5)
    headers = fill_cart(client, make_user(UserRole.CLIENT), store, (drill, 1))
    order_id = client.post(CHECKOUT, headers=headers).json()["order_id"]
    stripe.fail_cancel = True  # Stripe refuse l'annulation : le paiement vient d'aboutir
    assert checkout_service.expire_due(db, stripe, now=datetime.now(UTC) + timedelta(minutes=16)) == 0
    db.expire_all()
    assert db.get(Order, order_id).status == OrderStatus.PENDING_PAYMENT  # le webhook la confirmera


def test_paid_webhook_confirms_the_order_and_clears_the_cart(client, db, make_user, shop, stripe):
    store, stocked = shop
    drill = stocked("PERC-18V", 5)
    alice = make_user(UserRole.CLIENT)
    headers = fill_cart(client, alice, store, (drill, 1))
    body = client.post(CHECKOUT, headers=headers).json()
    order = db.get(Order, body["order_id"])
    event = {
        "id": "evt_paid_cart",
        "type": "payment_intent.succeeded",
        "data": {
            "object": {
                "id": order.stripe_payment_intent_id,
                "amount_received": body["total_cents"],
                "currency": "cad",
            }
        },
    }
    assert payment_service.handle_event(db, event, None) == "paid"
    db.expire_all()
    assert db.get(Order, order.id).status == OrderStatus.PAID
    assert db.scalar(select(func.count()).select_from(CartItem)) == 0
    assert stock(db, drill, store) == (5, 1)  # reste réservé jusqu'à la cueillette


# ---------------------------------------------------------------------------
# Défi A-D1 : 50 acheteurs simultanés pour 5 unités, par HTTP
# ---------------------------------------------------------------------------
def test_a_d1_fifty_concurrent_http_checkouts_for_five_units(db, make_user, shop, stripe, monkeypatch):
    store, stocked = shop
    last_units = stocked("DERNIERES-UNITES", 5)
    buyers = [make_user(UserRole.CLIENT) for _ in range(50)]
    with TestClient(app, base_url="https://testserver") as c:
        tokens = [fill_cart(c, user, store, (last_units, 1)) for user in buyers]
    monkeypatch.setattr(limiter, "enabled", False)  # 50 clients distincts derrière la même adresse de test
    start = Barrier(50)

    def buy(headers):
        with TestClient(app, base_url="https://testserver") as c:
            start.wait()
            response = c.post(CHECKOUT, headers=headers)
            return response.status_code, response.json().get("detail", {}).get(
                "code"
            ) if response.status_code != 201 else None

    with ThreadPoolExecutor(max_workers=50) as pool:
        results = list(pool.map(buy, tokens))

    assert sum(1 for status, _ in results if status == 201) == 5
    assert sorted({(s, c) for s, c in results if s != 201}) == [(409, "insufficient_stock")]
    assert stock(db, last_units, store) == (5, 5)  # aucune survente
    assert (
        db.scalar(select(func.count()).select_from(Order).where(Order.status == OrderStatus.PENDING_PAYMENT))
        == 5
    )
    assert inventory_service.find_discrepancies(db) == []
