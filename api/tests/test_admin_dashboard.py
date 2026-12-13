"""Tableau de bord administrateur : chiffres calculés sur les vraies commandes."""

import uuid
from datetime import UTC, date, datetime

import pytest

from app.models import Order, OrderItem, OrderStatus, UserRole
from app.services import admin_dashboard_service
from tests.conftest import auth_header

URL = "/api/v1/admin/dashboard"
TODAY = date(2026, 12, 8)  # mardi


@pytest.fixture(autouse=True)
def _fixed_today(monkeypatch):
    monkeypatch.setattr(admin_dashboard_service, "today_local", lambda: TODAY)


@pytest.fixture
def shop(db, make_store, make_product, make_user):
    stores = {"stj": make_store("Saint-Jérôme"), "mtb": make_store("Mont-Tremblant")}
    products = {
        "drill": make_product("DRILL", price_cents=10000),
        "salt": make_product("SALT", price_cents=1000),
    }
    client = make_user(UserRole.CLIENT)

    def order(store, created_at, status=OrderStatus.PAID, lines=(("drill", 1),), discount=0):
        subtotal = sum(products[p].price_cents * q for p, q in lines)
        o = Order(
            number=f"QL-{uuid.uuid4().hex[:8].upper()}",
            user_id=client.id,
            store_id=stores[store].id,
            status=status,
            subtotal_cents=subtotal,
            discount_cents=discount,
            gst_cents=500,
            qst_cents=997,
            total_cents=subtotal - discount + 500 + 997,
            created_at=created_at,
        )
        db.add(o)
        db.flush()
        for p, q in lines:
            db.add(
                OrderItem(
                    order_id=o.id,
                    product_id=products[p].id,
                    quantity=q,
                    unit_price_cents=products[p].price_cents,
                    product_name_snapshot=products[p].name_fr,
                )
            )
        db.commit()
        return o

    return stores, products, order


def at(day: int, hour: int) -> datetime:
    return datetime(2026, 12, day, hour, tzinfo=UTC)


def test_totals_count_only_real_sales_net_of_discount_and_taxes(client, admin_headers, shop):
    stores, _, order = shop
    order("stj", at(8, 15))  # 100 $
    order("stj", at(7, 15), OrderStatus.PICKED_UP, discount=2000)  # 80 $
    order("mtb", at(6, 15), OrderStatus.READY_FOR_PICKUP, lines=(("salt", 3),))  # 30 $
    order("stj", at(8, 16), OrderStatus.PENDING_PAYMENT)  # pas une vente
    order("stj", at(8, 17), OrderStatus.CANCELLED)  # pas une vente
    order("mtb", at(8, 18), OrderStatus.REFUNDED)  # pas une vente
    order("stj", at(1, 15))  # période précédente (25 nov. – 1er déc.)

    body = client.get(URL, params={"days": 7}, headers=admin_headers).json()

    assert body["start"] == "2026-12-02" and body["end"] == "2026-12-08"
    assert body["totals"] == {
        "sales_cents": 21000,
        "orders": 3,
        "average_basket_cents": 7000,
        "previous_sales_cents": 10000,
        "previous_orders": 1,
        "previous_average_basket_cents": 10000,
    }
    assert body["status_counts"]["paid"] == 1
    assert body["status_counts"]["cancelled"] == 1
    assert body["status_counts"]["refunded"] == 1
    assert body["status_counts"]["pending_payment"] == 1
    # Une ligne par jour et par magasin, zéros compris.
    assert len(body["sales"]) == 7 * 2
    stj_today = next(
        s for s in body["sales"] if s["date"] == "2026-12-08" and s["store_id"] == str(stores["stj"].id)
    )
    assert stj_today == {
        "date": "2026-12-08",
        "store_id": str(stores["stj"].id),
        "sales_cents": 10000,
        "orders": 1,
    }


def test_days_follow_quebec_time(client, admin_headers, shop):
    stores, _, order = shop
    order("stj", at(8, 3))  # 22 h le 7 décembre à Montréal
    sales = client.get(URL, params={"days": 7}, headers=admin_headers).json()["sales"]
    by_date = {s["date"]: s["sales_cents"] for s in sales if s["store_id"] == str(stores["stj"].id)}
    assert by_date["2026-12-07"] == 10000 and by_date["2026-12-08"] == 0


def test_store_filter_and_top_products(client, admin_headers, shop):
    stores, _, order = shop
    order("stj", at(8, 15), lines=(("salt", 5),))  # 50 $ de sel
    order("stj", at(7, 15), lines=(("drill", 1), ("salt", 1)))  # 100 $ perceuse + 10 $ sel
    order("mtb", at(7, 15), lines=(("drill", 4),))  # autre magasin : exclu

    body = client.get(
        URL, params={"days": 7, "store_id": str(stores["stj"].id)}, headers=admin_headers
    ).json()

    assert body["store_ids"] == [str(stores["stj"].id)]
    assert body["totals"]["sales_cents"] == 16000
    assert [(p["sku"], p["units"], p["sales_cents"]) for p in body["top_products"]] == [
        ("DRILL", 1, 10000),
        ("SALT", 6, 6000),
    ]


def test_empty_period_has_zeros_not_errors(client, admin_headers, shop):
    body = client.get(URL, params={"days": 28}, headers=admin_headers).json()
    assert body["totals"]["sales_cents"] == 0 and body["totals"]["average_basket_cents"] == 0
    assert body["top_products"] == []
    assert len(body["sales"]) == 28 * 2


@pytest.mark.parametrize("role", [UserRole.CLIENT, UserRole.CLERK, UserRole.MANAGER])
def test_dashboard_is_admin_only(client, make_user, role):
    response = client.get(URL, headers=auth_header(make_user(role), mfa=True))
    assert response.status_code == 403


def test_dashboard_requires_authentication(client):
    assert client.get(URL).status_code == 401
