"""#185 : filtres (A-CAT-04), avis modérés (A-CAT-05) et « souvent achetés ensemble » (A-CAT-06)."""

import uuid

import pytest

from app.models import Order, OrderItem, OrderStatus, UserRole
from app.services import inventory_service
from tests.conftest import auth_header, error_code

PRODUCTS = "/api/v1/products"
MODERATION = "/api/v1/admin/reviews"


@pytest.fixture
def catalog(db, make_store, make_brand, make_product):
    s1, s2 = make_store("Saint-Jérôme"), make_store("Laval")
    dewalt, bosch = make_brand("DeWalt"), make_brand("Bosch")
    products = {
        "cheap": make_product("VIS-100", price_cents=499, brand_id=bosch.id),
        "mid": make_product("SCIE-200", price_cents=4999, brand_id=dewalt.id),
        "pricey": make_product("PERC-300", price_cents=19999, brand_id=dewalt.id),
    }
    inventory_service.create_initial_stock(
        db, product_id=products["mid"].id, store_id=s1.id, quantity=5, reorder_threshold=1, reason="t"
    )
    inventory_service.create_initial_stock(
        db, product_id=products["pricey"].id, store_id=s2.id, quantity=0, reorder_threshold=1, reason="t"
    )
    db.commit()
    return {"s1": s1, "s2": s2, "dewalt": dewalt, **products}


def skus(response) -> list[str]:
    assert response.status_code == 200, response.text
    return sorted(item["sku"] for item in response.json()["items"])


def test_price_brand_and_store_filters_combine(client, catalog):
    get = lambda **p: client.get(PRODUCTS, params=p)  # noqa: E731
    assert skus(get(min_price_cents=1000)) == ["PERC-300", "SCIE-200"]
    assert skus(get(max_price_cents=5000)) == ["SCIE-200", "VIS-100"]
    assert skus(get(min_price_cents=1000, max_price_cents=5000)) == ["SCIE-200"]
    assert skus(get(brand_id=str(catalog["dewalt"].id), min_price_cents=10000)) == ["PERC-300"]
    assert skus(get(store_id=str(catalog["s1"].id))) == ["SCIE-200"]
    assert skus(get(store_id=str(catalog["s2"].id))) == []  # rupture : non disponible
    bad = get(min_price_cents=5000, max_price_cents=1000)
    assert bad.status_code == 422 and error_code(bad) == "invalid_price_range"
    assert get(store_id=str(uuid.uuid4())).status_code == 404


@pytest.fixture
def buy(db, make_store):
    store = make_store("Comptoir")

    def _buy(user, *products, status=OrderStatus.PICKED_UP):
        order = Order(
            number=f"QL-{uuid.uuid4().hex[:8].upper()}",
            user_id=user.id,
            store_id=store.id,
            status=status,
            subtotal_cents=1000,
            gst_cents=50,
            qst_cents=100,
            total_cents=1150,
        )
        db.add(order)
        db.flush()
        for product in products:
            db.add(
                OrderItem(
                    order_id=order.id,
                    product_id=product.id,
                    quantity=1,
                    unit_price_cents=1000,
                    product_name_snapshot=product.name_fr,
                )
            )
        db.commit()
        return order

    return _buy


def review(client, user, product, **body):
    payload = {"rating": 4, "title": "Solide", "body": "Très bonne perceuse pour le prix."} | body
    return client.post(f"{PRODUCTS}/{product.id}/reviews", headers=auth_header(user), json=payload)


def test_only_buyers_review_and_reviews_wait_for_moderation(client, catalog, make_user, buy):
    alice, bob, admin = make_user(UserRole.CLIENT), make_user(UserRole.CLIENT), make_user(UserRole.ADMIN)
    drill = catalog["pricey"]
    buy(bob, drill, status=OrderStatus.PAID)  # payé mais pas encore récupéré
    assert error_code(review(client, bob, drill)) == "purchase_required"
    buy(alice, drill)

    script = "<script>alert('x')</script> Excellent\x07 outil!"
    created = review(client, alice, drill, body=script, rating=5)
    assert created.status_code == 201 and created.json()["status"] == "pending"
    assert (
        created.json()["body"] == "<script>alert('x')</script> Excellent outil!"
    )  # texte brut, sans contrôle
    assert review(client, alice, drill).status_code == 409
    assert review(client, alice, drill, rating=6).status_code == 422

    public = client.get(f"{PRODUCTS}/{drill.id}/reviews").json()
    assert public["total"] == 0 and public["average_rating"] is None  # invisible avant modération

    queue = client.get(MODERATION, headers=auth_header(admin)).json()
    assert queue["total"] == 1
    assert client.get(MODERATION, headers=auth_header(alice)).status_code == 403
    review_id = queue["items"][0]["id"]
    approved = client.post(f"{MODERATION}/{review_id}/approve", headers=auth_header(admin))
    assert approved.status_code == 200 and approved.json()["status"] == "approved"

    public = client.get(f"{PRODUCTS}/{drill.id}/reviews").json()
    assert public["total"] == 1 and public["average_rating"] == 5.0
    item = public["items"][0]
    assert item["author"] == f"{alice.first_name} {alice.last_name[0]}." and "email" not in item


def test_bought_together_needs_enough_orders(client, catalog, make_user, buy):
    alice, bob = make_user(UserRole.CLIENT), make_user(UserRole.CLIENT)
    drill, saw, screws = catalog["pricey"], catalog["mid"], catalog["cheap"]
    buy(alice, drill, screws)
    assert client.get(f"{PRODUCTS}/{drill.id}/related").json() == []  # une seule commande : rien
    buy(bob, drill, screws, saw)
    buy(bob, drill, screws, status=OrderStatus.PENDING_PAYMENT)  # non payée : ignorée
    related = client.get(f"{PRODUCTS}/{drill.id}/related").json()
    assert [(r["sku"], r["support"]) for r in related] == [("VIS-100", 2)]
