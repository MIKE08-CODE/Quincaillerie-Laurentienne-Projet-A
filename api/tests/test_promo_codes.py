# ruff: noqa: F811 — fixtures pytest importées de test_checkout
"""A-ORD-10 (#202) : promotions administrables et codes promotionnels à usage limité, même en concurrence."""

from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from threading import Barrier

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.rate_limit import limiter
from app.main import app
from app.models import Order, OrderStatus, PromoCode, UserRole
from app.services import checkout_service
from tests.conftest import auth_header, error_code
from tests.test_checkout import CHECKOUT, fill_cart, shop, stripe  # noqa: F401 — fixtures partagées

NOW = datetime.now(UTC)


def make_code(client, admin_headers, code="HIVER10", **extra):
    body = {
        "code": code,
        "percent_bps": 1000,
        "starts_at": (NOW - timedelta(days=1)).isoformat(),
        "ends_at": (NOW + timedelta(days=30)).isoformat(),
    } | extra
    return client.post("/api/v1/admin/promo-codes", headers=admin_headers, json=body)


def test_admin_manages_promotions_and_codes(client, admin_headers, make_product, make_user):
    product = make_product("PERC-18V", price_cents=10000)
    promo = client.post(
        "/api/v1/admin/promotions",
        headers=admin_headers,
        json={
            "product_id": str(product.id),
            "percent_bps": 1500,
            "starts_at": NOW.isoformat(),
            "ends_at": (NOW + timedelta(days=7)).isoformat(),
        },
    )
    assert promo.status_code == 201
    assert len(client.get("/api/v1/admin/promotions", headers=admin_headers).json()) == 1
    both = client.post(
        "/api/v1/admin/promotions",
        headers=admin_headers,
        json={
            "product_id": str(product.id),
            "percent_bps": 10,
            "discount_cents": 5,
            "starts_at": NOW.isoformat(),
            "ends_at": (NOW + timedelta(days=1)).isoformat(),
        },
    )
    assert both.status_code == 422
    assert make_code(client, admin_headers, code="hiver10", max_uses=100).json()["code"] == "HIVER10"
    assert error_code(make_code(client, admin_headers, code="HIVER10")) == "promo_code_taken"
    manager = auth_header(make_user(UserRole.MANAGER))
    assert client.get("/api/v1/admin/promo-codes", headers=manager).status_code == 403
    assert (
        client.delete(f"/api/v1/admin/promotions/{promo.json()['id']}", headers=admin_headers).status_code
        == 204
    )


def test_code_discount_applies_after_automatic_promotions(client, db, admin_headers, make_user, shop, stripe):  # noqa: F811
    store, stocked = shop
    product = stocked("SCIE-001", 5, price_cents=10000)
    make_code(client, admin_headers, code="FIXE5", percent_bps=None, discount_cents=500)
    buyer = make_user(UserRole.CLIENT)
    headers = fill_cart(client, buyer, store, (product, 2))
    response = client.post(CHECKOUT, headers=headers, params={"promo_code": "fixe5"})
    assert response.status_code == 201, response.text
    body = response.json()
    assert (body["subtotal_cents"], body["discount_cents"]) == (20000, 500)
    assert db.scalar(select(PromoCode.used_count).where(PromoCode.code == "FIXE5")) == 1
    bad = client.post(CHECKOUT, headers=headers, params={"promo_code": "INCONNU"})
    assert bad.status_code == 422 and error_code(bad) == "promo_code_invalid"


def test_expired_unpaid_order_gives_the_use_back(client, db, admin_headers, make_user, shop, stripe):  # noqa: F811
    store, stocked = shop
    product = stocked("VIS-100", 5)
    make_code(client, admin_headers, code="UNEFOIS", max_uses=1)
    headers = fill_cart(client, make_user(UserRole.CLIENT), store, (product, 1))
    assert client.post(CHECKOUT, headers=headers, params={"promo_code": "UNEFOIS"}).status_code == 201
    order = db.scalar(select(Order).where(Order.status == OrderStatus.PENDING_PAYMENT))
    order.created_at = datetime.now(UTC) - timedelta(minutes=20)
    db.commit()
    checkout_service.expire_due(db, stripe)
    db.expire_all()
    assert db.scalar(select(PromoCode.used_count).where(PromoCode.code == "UNEFOIS")) == 0


def test_a_limited_code_is_never_used_beyond_its_limit_even_concurrently(
    db,
    admin_headers,
    make_user,
    shop,
    stripe,
    monkeypatch,  # noqa: F811
):
    store, stocked = shop
    product = stocked("PELLE-01", 100)
    with TestClient(app, base_url="https://testserver") as c:
        assert make_code(c, admin_headers, code="LIMITE3", max_uses=3).status_code == 201
        tokens = [fill_cart(c, make_user(UserRole.CLIENT), store, (product, 1)) for _ in range(12)]
    monkeypatch.setattr(limiter, "enabled", False)
    start = Barrier(12)

    def buy(headers):
        with TestClient(app, base_url="https://testserver") as c:
            start.wait()
            response = c.post(CHECKOUT, headers=headers, params={"promo_code": "LIMITE3"})
            return response.status_code, response.json().get("detail", {}).get(
                "code"
            ) if response.status_code != 201 else None

    with ThreadPoolExecutor(max_workers=12) as pool:
        results = list(pool.map(buy, tokens))
    assert sum(1 for status, _ in results if status == 201) == 3
    assert {code for status, code in results if status != 201} == {"promo_code_exhausted"}
    db.expire_all()
    assert db.scalar(select(PromoCode.used_count).where(PromoCode.code == "LIMITE3")) == 3
