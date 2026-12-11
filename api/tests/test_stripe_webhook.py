"""A-ORD-05, A-ORD-06 et défi A-D3 (#73) : webhooks Stripe signés et idempotents, paiements tardifs.

Stripe est SIMULÉ : les événements sont signés localement avec un secret de test (même schéma HMAC que
Stripe) et le remboursement est un faux client. Aucun appel réseau, aucune vraie clé.
"""

import hashlib
import hmac
import json
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy import func, select

from app.api.v1.routers import webhooks
from app.core.config import Settings
from app.main import app
from app.models import Order, OrderStatus, OrderStatusHistory, PaymentEvent, UserRole
from app.payments.stripe_client import SignatureError, StripeClient, verify_signature
from tests.conftest import error_code

URL = "/api/v1/webhooks/stripe"
SECRET = "whsec_test_secret_for_unit_tests"
BASE = {
    "database_url": "postgresql+psycopg://x:y@localhost/z",
    "mfa_encryption_key": "k",
    "secret_key": "x" * 40,
}


def sign(payload: bytes, *, secret: str = SECRET, timestamp: int | None = None) -> str:
    t = int(time.time()) if timestamp is None else timestamp
    digest = hmac.new(secret.encode(), f"{t}.".encode() + payload, hashlib.sha256).hexdigest()
    return f"t={t},v1={digest}"


def event(
    intent_id: str, amount: int, *, event_id: str | None = None, kind: str = "payment_intent.succeeded"
) -> bytes:
    return json.dumps(
        {
            "id": event_id or f"evt_{uuid.uuid4().hex}",
            "type": kind,
            "data": {
                "object": {
                    "id": intent_id,
                    "amount_received": amount,
                    "currency": "cad",
                    "status": "succeeded",
                    "receipt_email": "client@example.com",
                }
            },
        }
    ).encode()


class FakeStripe:
    refunds: list[tuple[str, str]] = []

    def __init__(self, key: str) -> None:
        pass

    def refund(self, payment_intent_id: str, *, idempotency_key: str) -> dict:
        FakeStripe.refunds.append((payment_intent_id, idempotency_key))
        return {"id": "re_test"}


@pytest.fixture(autouse=True)
def stripe_settings(monkeypatch):
    settings = Settings(**BASE, stripe_secret_key="sk_test_fictive", stripe_webhook_secret=SECRET)
    monkeypatch.setattr(webhooks, "get_settings", lambda: settings)
    monkeypatch.setattr(webhooks, "StripeClient", FakeStripe)
    FakeStripe.refunds = []
    return settings


@pytest.fixture
def make_order(db, make_user, make_store):
    owner, store = make_user(UserRole.CLIENT), make_store()

    def _make(status: OrderStatus = OrderStatus.PENDING_PAYMENT, total: int = 11498) -> Order:
        order = Order(
            number=f"QL-{uuid.uuid4().hex[:10].upper()}",
            user_id=owner.id,
            store_id=store.id,
            status=status,
            subtotal_cents=10000,
            gst_cents=500,
            qst_cents=total - 10500,
            total_cents=total,
            stripe_payment_intent_id=f"pi_{uuid.uuid4().hex[:20]}",
        )
        db.add(order)
        db.commit()
        return order

    return _make


def post(client, payload: bytes, signature: str | None = "auto"):
    headers = {"Content-Type": "application/json"}
    if signature == "auto":
        headers["Stripe-Signature"] = sign(payload)
    elif signature is not None:
        headers["Stripe-Signature"] = signature
    return client.post(URL, content=payload, headers=headers)


def status_of(db, order: Order) -> OrderStatus:
    db.expire_all()
    return db.get(Order, order.id).status


# ---------------------------------------------------------------------------
# Signature (A-ORD-05, défi A-D3 : webhook falsifié → 400)
# ---------------------------------------------------------------------------
def test_valid_signature_marks_the_order_paid_by_the_system(client, db, make_order):
    order = make_order()
    response = post(client, event(order.stripe_payment_intent_id, order.total_cents))
    assert response.status_code == 200 and response.json() == {"received": True, "outcome": "paid"}
    assert status_of(db, order) == OrderStatus.PAID
    history = db.scalars(select(OrderStatusHistory).where(OrderStatusHistory.order_id == order.id)).one()
    assert (history.from_status, history.to_status, history.actor_id) == (
        OrderStatus.PENDING_PAYMENT,
        OrderStatus.PAID,
        None,  # acteur système
    )


@pytest.mark.parametrize(
    "header",
    [
        None,  # aucune signature
        "t=1,v1=abc",  # trop ancienne et fausse
        "v1=abcdef",  # sans horodatage
        "n'importe quoi",
    ],
)
def test_unsigned_or_malformed_webhooks_are_rejected(client, db, make_order, header):
    order = make_order()
    response = post(client, event(order.stripe_payment_intent_id, order.total_cents), signature=header)
    assert response.status_code == 400 and error_code(response) == "invalid_signature"
    assert status_of(db, order) == OrderStatus.PENDING_PAYMENT
    assert db.scalar(select(func.count()).select_from(PaymentEvent)) == 0


def test_forged_webhook_signed_with_another_secret_is_rejected(client, db, make_order):
    order = make_order()
    payload = event(order.stripe_payment_intent_id, order.total_cents)
    response = post(client, payload, signature=sign(payload, secret="whsec_attaquant"))
    assert response.status_code == 400
    assert status_of(db, order) == OrderStatus.PENDING_PAYMENT


def test_tampered_body_is_rejected(client, db, make_order):
    order = make_order()
    original = event(order.stripe_payment_intent_id, 1)
    tampered = original.replace(b'"amount_received": 1', f'"amount_received": {order.total_cents}'.encode())
    assert post(client, tampered, signature=sign(original)).status_code == 400


def test_replayed_old_signature_is_rejected():
    payload = b'{"id": "evt_1"}'
    with pytest.raises(SignatureError, match="tolérance"):
        verify_signature(payload, sign(payload, timestamp=1_000), SECRET, now=1_000 + 301)
    verify_signature(payload, sign(payload, timestamp=1_000), SECRET, now=1_000 + 299)  # dans la tolérance


# ---------------------------------------------------------------------------
# Idempotence (A-ORD-06, défi A-D3 : rejouer deux fois → une seule commande payée)
# ---------------------------------------------------------------------------
def test_same_event_replayed_is_processed_once(client, db, make_order):
    order = make_order()
    payload = event(order.stripe_payment_intent_id, order.total_cents, event_id="evt_replay_1")
    assert post(client, payload).json()["outcome"] == "paid"
    assert post(client, payload).json()["outcome"] == "duplicate"
    assert db.scalar(select(func.count()).select_from(OrderStatusHistory)) == 1
    assert db.scalar(select(func.count()).select_from(PaymentEvent)) == 1


def test_simultaneous_deliveries_of_the_same_event_are_processed_once(db, make_order):
    order = make_order()
    payload = event(order.stripe_payment_intent_id, order.total_cents, event_id="evt_parallel_1")
    start = Barrier(5)

    def deliver(_):
        with TestClient(app, base_url="https://testserver") as c:
            start.wait()
            return post(c, payload).json()["outcome"]

    with ThreadPoolExecutor(max_workers=5) as pool:
        outcomes = sorted(pool.map(deliver, range(5)))
    assert outcomes.count("paid") == 1 and outcomes.count("duplicate") == 4
    assert db.scalar(select(func.count()).select_from(OrderStatusHistory)) == 1


def test_distinct_events_for_the_same_payment_change_nothing_twice(client, db, make_order):
    order = make_order()
    assert post(client, event(order.stripe_payment_intent_id, order.total_cents)).json()["outcome"] == "paid"
    assert (
        post(client, event(order.stripe_payment_intent_id, order.total_cents)).json()["outcome"]
        == "already_processed"
    )
    assert db.scalar(select(func.count()).select_from(OrderStatusHistory)) == 1


# ---------------------------------------------------------------------------
# Paiements tardifs et incohérents (décision de #73)
# ---------------------------------------------------------------------------
@pytest.mark.parametrize("late_status", [OrderStatus.EXPIRED, OrderStatus.CANCELLED])
def test_late_payment_on_an_expired_order_is_refunded_once(client, db, make_order, late_status):
    order = make_order(status=late_status)
    payload = event(order.stripe_payment_intent_id, order.total_cents, event_id="evt_late_1")
    assert post(client, payload).json()["outcome"] == "late_payment_refunded"
    assert post(client, payload).json()["outcome"] == "duplicate"
    assert FakeStripe.refunds == [
        (order.stripe_payment_intent_id, f"refund-{order.stripe_payment_intent_id}")
    ]
    assert status_of(db, order) == late_status  # l'état final ne change pas


def test_amount_mismatch_does_not_confirm_the_order(client, db, make_order):
    order = make_order()
    assert (
        post(client, event(order.stripe_payment_intent_id, order.total_cents - 1)).json()["outcome"]
        == "amount_mismatch"
    )
    assert status_of(db, order) == OrderStatus.PENDING_PAYMENT


def test_unknown_payment_intent_and_other_events_are_recorded_without_effect(client, db):
    assert post(client, event("pi_inconnu", 100)).json()["outcome"] == "unknown_payment_intent"
    assert (
        post(client, event("pi_x", 100, kind="payment_intent.payment_failed")).json()["outcome"]
        == "payment_failed"
    )
    assert post(client, event("pi_x", 100, kind="charge.updated")).json()["outcome"] == "ignored"
    assert db.scalar(select(func.count()).select_from(PaymentEvent)) == 3


def test_stored_payload_is_minimal_without_customer_data(client, db, make_order):
    order = make_order()
    post(client, event(order.stripe_payment_intent_id, order.total_cents, event_id="evt_min_1"))
    stored = db.get(PaymentEvent, "evt_min_1")
    assert stored.payload == {
        "object_id": order.stripe_payment_intent_id,
        "amount": order.total_cents,
        "currency": "cad",
        "status": "succeeded",
    }
    assert "client@example.com" not in json.dumps(stored.payload) and stored.processed_at is not None


# ---------------------------------------------------------------------------
# Configuration : mode test seulement
# ---------------------------------------------------------------------------
def test_webhook_is_unavailable_without_configuration(client, monkeypatch):
    monkeypatch.setattr(webhooks, "get_settings", lambda: Settings(**BASE))
    response = post(client, b"{}")
    assert response.status_code == 503 and error_code(response) == "payments_unavailable"


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("stripe_secret_key", "sk_live_reel"),
        ("stripe_publishable_key", "pk_live_reel"),
        ("stripe_webhook_secret", "pas_un_whsec"),
    ],
)
def test_live_or_malformed_keys_are_refused_at_startup(field, value):
    with pytest.raises(ValidationError) as error:
        Settings(**BASE, **{field: value})
    assert value not in str(error.value)


def test_stripe_client_refuses_live_keys():
    with pytest.raises(ValueError, match="TEST"):
        StripeClient("sk_live_reel")


def test_oversized_webhook_is_rejected(client):
    assert post(client, b"x" * (64 * 1024 + 1)).status_code == 413


def test_payment_confirmation_email_has_number_and_summary(client, db, make_order):
    """A-ORD-08 : un courriel avec le numéro et le résumé suit la confirmation du paiement."""
    from app.services import email_service

    order = make_order()
    email_service.outbox.clear()
    assert post(client, event(order.stripe_payment_intent_id, order.total_cents)).json()["outcome"] == "paid"
    assert len(email_service.outbox) == 1
    mail = email_service.outbox[0]
    assert order.number in mail.subject and "Total" in mail.body
    # Rejeu du même paiement : aucun second courriel.
    post(client, event(order.stripe_payment_intent_id, order.total_cents))
    assert len(email_service.outbox) == 1
