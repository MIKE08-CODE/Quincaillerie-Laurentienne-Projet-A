"""A-INV-01, A-INV-02 et défi A-D4 (#99) : stock du magasin, réception et traçabilité, par le personnel.

CA A-INV-01 : le stock courant égale la somme des mouvements (requête de vérification fournie).
A-INV-02 : le gérant saisit les quantités reçues pour une liste de produits.
A-D4 : le personnel du magasin 1 ne peut ni lire ni modifier le stock du magasin 2.
"""

from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.models import Inventory, StockMovement, UserRole
from app.services import inventory_service
from tests.conftest import auth_header, error_code

INVENTORY = "/api/v1/staff/inventory"
RECEIVE = f"{INVENTORY}/receive"
MOVEMENTS = f"{INVENTORY}/movements"
RECONCILE = f"{INVENTORY}/reconciliation"
UNKNOWN = "00000000-0000-4000-8000-000000000000"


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
        "admin": make_user(UserRole.ADMIN),
        "client": make_user(UserRole.CLIENT),
    }


@pytest.fixture
def stocked(db, make_product, stores):
    """Produit avec `quantity` unités au magasin 1 (seuil de réapprovisionnement 3)."""

    def _make(sku: str, quantity: int, *, threshold: int = 3):
        product = make_product(sku)
        inventory_service.create_initial_stock(
            db,
            product_id=product.id,
            store_id=stores[0].id,
            quantity=quantity,
            reorder_threshold=threshold,
            reason="amorçage",
        )
        db.commit()
        return product

    return _make


def receive(client, user, store, lines, reference=None):
    body = {"store_id": str(store.id), "lines": [{"product_id": str(p.id), "quantity": q} for p, q in lines]}
    if reference is not None:
        body["reference"] = reference
    return client.post(RECEIVE, headers=auth_header(user), json=body)


def on_hand(db, product, store) -> int:
    db.expire_all()
    return db.get(Inventory, (product.id, store.id)).on_hand


# ---------------------------------------------------------------------------
# Consultation du stock (A-INV-01)
# ---------------------------------------------------------------------------
def test_store_staff_sees_quantities_and_status(client, staff, stores, stocked):
    stocked("PERC-18V", 10)
    stocked("SCIE-001", 2)
    stocked("VIS-100", 0)
    response = client.get(
        INVENTORY, headers=auth_header(staff["clerk1"]), params={"store_id": str(stores[0].id)}
    )
    assert response.status_code == 200
    body = response.json()
    assert body["total"] == 3 and [i["sku"] for i in body["items"]] == ["PERC-18V", "SCIE-001", "VIS-100"]
    perceuse = body["items"][0]
    assert (perceuse["on_hand"], perceuse["reserved"], perceuse["available"]) == (10, 0, 10)
    assert [i["status"] for i in body["items"]] == ["in_stock", "low_stock", "out_of_stock"]


def test_inventory_filters_and_pagination(client, staff, stores, stocked):
    for i in range(5):
        stocked(f"VIS-{i:03d}", 10)
    stocked("PERC-18V", 1)
    headers, store = auth_header(staff["manager1"]), str(stores[0].id)
    assert (
        client.get(INVENTORY, headers=headers, params={"store_id": store, "q": "perc"}).json()["total"] == 1
    )
    assert (
        client.get(INVENTORY, headers=headers, params={"store_id": store, "status": "low_stock"}).json()[
            "total"
        ]
        == 1
    )
    page = client.get(INVENTORY, headers=headers, params={"store_id": store, "size": 2, "page": 3}).json()
    assert page["total"] == 6 and len(page["items"]) == 2
    assert client.get(INVENTORY, headers=headers, params={"store_id": store, "size": 51}).status_code == 422


def test_search_treats_wildcards_literally(client, staff, stores, stocked):
    stocked("PERC-18V", 1)
    response = client.get(
        INVENTORY, headers=auth_header(staff["clerk1"]), params={"store_id": str(stores[0].id), "q": "%"}
    )
    assert response.json()["total"] == 0


# ---------------------------------------------------------------------------
# Contrôle d'accès (défi A-D4)
# ---------------------------------------------------------------------------
@pytest.mark.parametrize("route", [INVENTORY, MOVEMENTS, RECONCILE])
def test_staff_of_store_1_cannot_read_store_2(client, staff, stores, route):
    response = client.get(route, headers=auth_header(staff["clerk1"]), params={"store_id": str(stores[1].id)})
    assert response.status_code == 403
    assert error_code(response) == "store_access_denied"


@pytest.mark.parametrize("route", [INVENTORY, MOVEMENTS, RECONCILE])
def test_clients_and_anonymous_are_refused(client, staff, stores, route):
    params = {"store_id": str(stores[0].id)}
    assert client.get(route, params=params).status_code == 401
    response = client.get(route, headers=auth_header(staff["client"]), params=params)
    assert response.status_code == 403 and error_code(response) == "insufficient_role"


def test_staff_without_mfa_is_refused(client, staff, stores):
    response = client.get(
        INVENTORY, headers=auth_header(staff["clerk1"], mfa=False), params={"store_id": str(stores[0].id)}
    )
    assert response.status_code == 403 and error_code(response) == "mfa_required"


def test_admin_sees_every_store_and_unknown_store_is_404(client, staff, stores):
    headers = auth_header(staff["admin"])
    assert client.get(INVENTORY, headers=headers, params={"store_id": str(stores[1].id)}).status_code == 200
    response = client.get(INVENTORY, headers=headers, params={"store_id": UNKNOWN})
    assert response.status_code == 404 and error_code(response) == "store_not_found"


def test_clerk_cannot_receive(client, staff, stores, make_product):
    response = receive(client, staff["clerk1"], stores[0], [(make_product("PERC-18V"), 5)])
    assert response.status_code == 403 and error_code(response) == "insufficient_role"


def test_manager_cannot_receive_into_another_store(client, db, staff, stores, stocked):
    drill = stocked("PERC-18V", 5)
    response = receive(client, staff["manager2"], stores[0], [(drill, 5)])
    assert response.status_code == 403 and error_code(response) == "store_access_denied"
    assert on_hand(db, drill, stores[0]) == 5  # rien n'a changé


# ---------------------------------------------------------------------------
# Réception (A-INV-02)
# ---------------------------------------------------------------------------
def test_manager_receives_a_delivery_slip(client, db, staff, stores, stocked, make_product):
    drill, saw = stocked("PERC-18V", 5), make_product("SCIE-001")  # la scie n'a pas encore de stock ici
    response = receive(
        client, staff["manager1"], stores[0], [(drill, 12), (saw, 4)], reference="BL-2026-0412"
    )
    assert response.status_code == 201
    movements = response.json()["movements"]
    assert sorted((m["sku"], m["quantity_delta"], m["type"]) for m in movements) == [
        ("PERC-18V", 12, "receipt"),
        ("SCIE-001", 4, "receipt"),
    ]
    assert all(m["actor_id"] == str(staff["manager1"].id) for m in movements)
    assert all("BL-2026-0412" in m["reason"] for m in movements)
    assert (on_hand(db, drill, stores[0]), on_hand(db, saw, stores[0])) == (17, 4)
    assert inventory_service.find_discrepancies(db) == []  # stock = somme des mouvements


def test_admin_can_receive_in_any_store(client, db, staff, stores, make_product):
    drill = make_product("PERC-18V")
    assert receive(client, staff["admin"], stores[1], [(drill, 3)]).status_code == 201
    assert on_hand(db, drill, stores[1]) == 3


def test_receipt_is_all_or_nothing(client, db, staff, stores, stocked, make_product):
    drill = stocked("PERC-18V", 5)
    retired = make_product("VIEUX-001")
    retired.is_active = False
    db.commit()

    response = receive(client, staff["manager1"], stores[0], [(drill, 10), (retired, 2)])
    assert response.status_code == 422 and error_code(response) == "product_inactive"

    body = {
        "store_id": str(stores[0].id),
        "lines": [{"product_id": str(drill.id), "quantity": 10}, {"product_id": UNKNOWN, "quantity": 1}],
    }
    response = client.post(RECEIVE, headers=auth_header(staff["manager1"]), json=body)
    assert response.status_code == 404 and error_code(response) == "product_not_found"

    assert on_hand(db, drill, stores[0]) == 5
    assert db.query(StockMovement).count() == 1  # seulement le stock de départ


@pytest.mark.parametrize(
    "lines",
    [
        [],
        [{"quantity": 1}],
        [{"product_id": UNKNOWN, "quantity": 0}],
        [{"product_id": UNKNOWN, "quantity": 10_001}],
        [{"product_id": UNKNOWN, "quantity": "3"}],
        [{"product_id": UNKNOWN, "quantity": 1}, {"product_id": UNKNOWN, "quantity": 2}],
    ],
)
def test_invalid_receipts_are_rejected(client, staff, stores, lines):
    response = client.post(
        RECEIVE, headers=auth_header(staff["manager1"]), json={"store_id": str(stores[0].id), "lines": lines}
    )
    assert response.status_code == 422


def test_unknown_fields_and_bad_reference_are_rejected(client, staff, stores, stocked):
    drill = stocked("PERC-18V", 1)
    base = {"store_id": str(stores[0].id), "lines": [{"product_id": str(drill.id), "quantity": 1}]}
    headers = auth_header(staff["manager1"])
    assert client.post(RECEIVE, headers=headers, json={**base, "unit_cost_cents": 100}).status_code == 422
    assert client.post(RECEIVE, headers=headers, json={**base, "reference": "<script>"}).status_code == 422


def test_same_delivery_slip_cannot_be_received_twice(client, db, staff, stores, stocked):
    drill = stocked("PERC-18V", 0)
    assert receive(client, staff["manager1"], stores[0], [(drill, 6)], reference="BL-7").status_code == 201
    response = receive(client, staff["manager1"], stores[0], [(drill, 6)], reference="BL-7")
    assert response.status_code == 409 and error_code(response) == "duplicate_receipt"
    assert on_hand(db, drill, stores[0]) == 6
    # Le même numéro dans un AUTRE magasin est une autre livraison.
    assert receive(client, staff["admin"], stores[1], [(drill, 6)], reference="BL-7").status_code == 201


# ---------------------------------------------------------------------------
# Traçabilité et réconciliation (A-INV-01)
# ---------------------------------------------------------------------------
def test_movements_are_listed_newest_first_with_author(client, staff, stores, stocked):
    drill = stocked("PERC-18V", 5)
    receive(client, staff["manager1"], stores[0], [(drill, 2)], reference="BL-1")
    response = client.get(
        MOVEMENTS,
        headers=auth_header(staff["clerk1"]),
        params={"store_id": str(stores[0].id), "product_id": str(drill.id)},
    )
    items = response.json()["items"]
    assert [(m["quantity_delta"], m["actor_id"]) for m in items] == [
        (2, str(staff["manager1"].id)),
        (5, None),
    ]
    only_receipts = client.get(
        MOVEMENTS,
        headers=auth_header(staff["clerk1"]),
        params={"store_id": str(stores[0].id), "type": "sale"},
    )
    assert only_receipts.json()["total"] == 0


def test_reconciliation_reports_consistent_stock_then_detects_tampering(client, db, staff, stores, stocked):
    drill = stocked("PERC-18V", 5)
    params, headers = {"store_id": str(stores[0].id)}, auth_header(staff["manager1"])
    assert client.get(RECONCILE, headers=headers, params=params).json() == {
        "store_id": str(stores[0].id),
        "consistent": True,
        "discrepancies": [],
    }
    db.get(Inventory, (drill.id, stores[0].id)).on_hand = 99  # modification hors grand livre
    db.commit()
    body = client.get(RECONCILE, headers=headers, params=params).json()
    assert body["consistent"] is False
    assert body["discrepancies"] == [{"product_id": str(drill.id), "on_hand": 99, "ledger_total": 5}]


# ---------------------------------------------------------------------------
# Concurrence
# ---------------------------------------------------------------------------
def _parallel(calls):
    start = Barrier(len(calls))

    def run(call):
        with TestClient(app, base_url="https://testserver") as c:
            start.wait()
            return call(c)

    with ThreadPoolExecutor(max_workers=len(calls)) as pool:
        return list(pool.map(run, calls))


def test_concurrent_receipts_on_the_same_product_are_all_counted(db, staff, stores, make_product):
    drill = make_product("PERC-18V")  # aucune ligne d'inventaire : créée par la première réception
    manager = staff["manager1"]
    statuses = _parallel(
        [lambda c, i=i: receive(c, manager, stores[0], [(drill, i + 1)]).status_code for i in range(8)]
    )
    assert statuses == [201] * 8
    assert on_hand(db, drill, stores[0]) == sum(range(1, 9))
    assert inventory_service.find_discrepancies(db) == []


def test_double_submission_of_the_same_slip_is_received_once(db, staff, stores, make_product):
    drill = make_product("PERC-18V")
    manager = staff["manager1"]
    statuses = _parallel(
        [lambda c: receive(c, manager, stores[0], [(drill, 5)], reference="BL-DOUBLE").status_code] * 2
    )
    assert sorted(statuses) == [201, 409]
    assert on_hand(db, drill, stores[0]) == 5
