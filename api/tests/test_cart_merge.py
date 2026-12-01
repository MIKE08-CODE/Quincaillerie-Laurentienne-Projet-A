"""A-ORD-01 — Fusion du panier invité à la connexion (#71).

« Panier invité en mémoire locale fusionné à la connexion. » Choix validés : F1 (maximum des deux
quantités, plafonné à 20 : fusion idempotente), F2 (produits inconnus ou désactivés ignorés et
signalés), F3 (magasin appliqué seulement s'il n'y en a pas), F4 (doublons refusés), F5 (0 à 50
articles), F6 (une seule transaction).
"""

import uuid

import pytest

from app.models import UserRole
from tests.conftest import auth_header, error_code

CART = "/api/v1/cart"
ITEMS = "/api/v1/cart/items"
MERGE = "/api/v1/cart/merge"


@pytest.fixture
def headers(make_user):
    return auth_header(make_user(UserRole.CLIENT))


def merge(client, headers, items, store_id=None):
    body = {"items": [{"product_id": str(p.id), "quantity": q} for p, q in items]}
    if store_id is not None:
        body["store_id"] = str(store_id)
    return client.post(MERGE, headers=headers, json=body)


def quantities(body) -> dict[str, int]:
    return {line["sku"]: line["quantity"] for line in body["items"]}


def test_merge_into_empty_cart(client, headers, make_product):
    drill, saw = make_product("PERC-18V", price_cents=1000), make_product("SCIE-001", price_cents=500)
    response = merge(client, headers, [(drill, 2), (saw, 1)])
    assert response.status_code == 200, response.text
    body = response.json()
    assert quantities(body) == {"PERC-18V": 2, "SCIE-001": 1}
    assert body["subtotal_cents"] == 2500  # prix lus en base
    assert body["ignored_items"] == []


def test_merge_keeps_the_larger_quantity(client, headers, make_product):
    """F1 : maximum des deux quantités, pas leur somme."""
    drill, saw = make_product("PERC-18V"), make_product("SCIE-001")
    client.post(ITEMS, headers=headers, json={"product_id": str(drill.id), "quantity": 5})
    client.post(ITEMS, headers=headers, json={"product_id": str(saw.id), "quantity": 1})

    body = merge(client, headers, [(drill, 3), (saw, 4)]).json()
    assert quantities(body) == {"PERC-18V": 5, "SCIE-001": 4}


def test_same_merge_twice_gives_the_same_cart(client, headers, make_product):
    """F1 : la fusion renvoyée après une coupure réseau ne double pas le panier (idempotence)."""
    drill, saw = make_product("PERC-18V"), make_product("SCIE-001")
    first = merge(client, headers, [(drill, 3), (saw, 2)]).json()
    second = merge(client, headers, [(drill, 3), (saw, 2)]).json()
    assert quantities(first) == quantities(second) == {"PERC-18V": 3, "SCIE-001": 2}
    assert first["items"] == second["items"]


def test_merge_never_exceeds_20(client, headers, make_product):
    drill = make_product("PERC-18V")
    client.post(ITEMS, headers=headers, json={"product_id": str(drill.id), "quantity": 20})
    assert quantities(merge(client, headers, [(drill, 20)]).json()) == {"PERC-18V": 20}


def test_unknown_and_inactive_products_are_ignored_and_reported(client, headers, make_product):
    """F2 : le reste du panier invité est fusionné."""
    drill = make_product("PERC-18V")
    old = make_product("VIEUX-001", is_active=False)
    missing = uuid.uuid4()

    response = client.post(
        MERGE,
        headers=headers,
        json={
            "items": [
                {"product_id": str(drill.id), "quantity": 2},
                {"product_id": str(old.id), "quantity": 1},
                {"product_id": str(missing), "quantity": 1},
            ]
        },
    )
    body = response.json()
    assert response.status_code == 200
    assert quantities(body) == {"PERC-18V": 2}
    assert sorted((i["product_id"], i["reason"]) for i in body["ignored_items"]) == sorted(
        [(str(old.id), "product_inactive"), (str(missing), "product_not_found")]
    )


def test_store_applied_when_cart_has_none(client, headers, make_product, make_store):
    """F3 : magasin choisi en mode invité, repris si le panier n'en a pas."""
    store = make_store("Mont-Tremblant")
    body = merge(client, headers, [(make_product("PERC-18V"), 1)], store_id=store.id).json()
    assert body["store_id"] == str(store.id)
    assert body["store_name"] == "Mont-Tremblant"


def test_existing_store_is_kept(client, headers, make_product, make_store):
    """F3 : un magasin déjà choisi (p. ex. sur le web) n'est pas remplacé en silence."""
    chosen, guest = make_store("Saint-Jérôme"), make_store("Mont-Tremblant")
    client.put(CART, headers=headers, json={"store_id": str(chosen.id)})

    body = merge(client, headers, [(make_product("PERC-18V"), 1)], store_id=guest.id).json()
    assert body["store_id"] == str(chosen.id)


def test_unknown_store_merges_nothing(client, headers, make_product):
    """F3 + F6 : magasin inconnu → 404 et aucun article fusionné."""
    response = merge(client, headers, [(make_product("PERC-18V"), 2)], store_id=uuid.uuid4())
    assert response.status_code == 404
    assert error_code(response) == "store_not_found"
    assert client.get(CART, headers=headers).json()["items"] == []


def test_empty_list_returns_the_cart_unchanged(client, headers, make_product):
    drill = make_product("PERC-18V")
    client.post(ITEMS, headers=headers, json={"product_id": str(drill.id), "quantity": 2})
    body = client.post(MERGE, headers=headers, json={"items": []}).json()
    assert quantities(body) == {"PERC-18V": 2}
    assert body["ignored_items"] == []


def test_duplicate_products_are_refused(client, headers, make_product):
    """F4 : un panier local n'a pas de doublon."""
    drill = make_product("PERC-18V")
    response = merge(client, headers, [(drill, 1), (drill, 2)])
    assert response.status_code == 422
    assert client.get(CART, headers=headers).json()["items"] == []


def test_more_than_50_items_is_refused(client, headers):
    """F5 : borne anti-abus."""
    items = [{"product_id": str(uuid.uuid4()), "quantity": 1} for _ in range(51)]
    assert client.post(MERGE, headers=headers, json={"items": items}).status_code == 422


@pytest.mark.parametrize(
    "item",
    [
        {"quantity": 0},
        {"quantity": 21},
        {"quantity": "2"},
        {"quantity": 1, "price_cents": 1},  # défi A-D2 : aucun prix accepté
    ],
)
def test_invalid_items_are_refused(client, headers, make_product, item):
    drill = make_product("PERC-18V")
    response = client.post(MERGE, headers=headers, json={"items": [{"product_id": str(drill.id), **item}]})
    assert response.status_code == 422


def test_requires_authentication(client):
    assert client.post(MERGE, json={"items": []}).status_code == 401


@pytest.mark.parametrize("role", [UserRole.CLERK, UserRole.MANAGER, UserRole.ADMIN])
def test_staff_cannot_merge(client, make_user, role):
    response = client.post(MERGE, headers=auth_header(make_user(role)), json={"items": []})
    assert response.status_code == 403
    assert error_code(response) == "insufficient_role"
