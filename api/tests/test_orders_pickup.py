"""#74 : suivi des commandes, code QR signé, préparation et validation de la cueillette.

Exigences : A-ORD-07 (suivi), A-INV-05 (préparation), A-PCK-01 (QR infalsifiable), A-PCK-02 (lecture du QR
ou numéro + nom; autre magasin ou déjà récupérée refusée), A-PCK-03 (commis et heure; seconde lecture
échoue), RA-A-06 (usage unique, son magasin, seulement `ready_for_pickup`), défi A-D4 (IDOR).
"""

import base64
import json
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from threading import Barrier

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.main import app
from app.models import Inventory, Order, OrderItem, OrderStatus, OrderStatusHistory, StockMovement, UserRole
from app.services import inventory_service, pickup_token
from tests.conftest import auth_header, error_code

ORDERS = "/api/v1/orders"
STAFF_ORDERS = "/api/v1/staff/orders"
VALIDATE = "/api/v1/staff/pickups/validate"


@pytest.fixture
def world(db, make_store, make_user, make_product):
    s1, s2 = make_store("Saint-Jérôme"), make_store("Mont-Tremblant")
    drill = make_product("PERC-18V", price_cents=12999)
    inventory_service.create_initial_stock(
        db, product_id=drill.id, store_id=s1.id, quantity=10, reorder_threshold=2, reason="test"
    )
    db.commit()
    people = {
        "alice": make_user(UserRole.CLIENT),
        "bob": make_user(UserRole.CLIENT),
        "clerk1": make_user(UserRole.CLERK, stores=[s1]),
        "clerk2": make_user(UserRole.CLERK, stores=[s2]),
    }
    people["alice"].last_name = "Gagnon"
    db.commit()
    return {"s1": s1, "s2": s2, "drill": drill, **people}


@pytest.fixture
def paid_order(db, world):
    """Commande payée d'Alice au magasin 1 : 2 perceuses réservées (#72)."""

    def _make(quantity: int = 2) -> Order:
        order = Order(
            number=f"QL-{uuid.uuid4().hex[:8].upper()}",
            user_id=world["alice"].id,
            store_id=world["s1"].id,
            status=OrderStatus.PAID,
            subtotal_cents=12999 * quantity,
            gst_cents=650 * quantity,
            qst_cents=1297 * quantity,
            total_cents=(12999 + 650 + 1297) * quantity,
        )
        db.add(order)
        db.flush()
        db.add(
            OrderItem(
                order_id=order.id,
                product_id=world["drill"].id,
                quantity=quantity,
                unit_price_cents=12999,
                product_name_snapshot="Perceuse-visseuse sans fil 18 V",
            )
        )
        inventory_service.reserve_for_order(
            db, order_id=order.id, store_id=world["s1"].id, lines=[(world["drill"].id, quantity)]
        )
        db.commit()
        return order

    return _make


def ready(client, world, order) -> None:
    h = auth_header(world["clerk1"])
    assert client.post(f"{STAFF_ORDERS}/{order.id}/prepare", headers=h).status_code == 200
    assert client.post(f"{STAFF_ORDERS}/{order.id}/ready", headers=h).status_code == 200


def qr(client, world, order) -> str:
    response = client.get(f"{ORDERS}/{order.id}/pickup-qr", headers=auth_header(world["alice"]))
    assert response.status_code == 200
    return response.json()["token"]


def validate(client, user, store, **body):
    return client.post(VALIDATE, headers=auth_header(user), json={"store_id": str(store.id), **body})


# ---------------------------------------------------------------------------
# Suivi des commandes (A-ORD-07) et IDOR (A-D4)
# ---------------------------------------------------------------------------
def test_client_lists_and_reads_own_orders_with_history(client, world, paid_order):
    order = paid_order()
    ready(client, world, order)
    listing = client.get(ORDERS, headers=auth_header(world["alice"])).json()
    assert listing["total"] == 1 and listing["items"][0]["number"] == order.number
    detail = client.get(f"{ORDERS}/{order.id}", headers=auth_header(world["alice"])).json()
    assert detail["items"][0] == {
        "product_id": str(world["drill"].id),
        "name": "Perceuse-visseuse sans fil 18 V",
        "quantity": 2,
        "unit_price_cents": 12999,
        "line_total_cents": 25998,
    }
    assert [h["status"] for h in detail["history"]] == ["preparing", "ready_for_pickup"]
    assert "actor_id" not in json.dumps(detail)  # identité du personnel non exposée au client


def test_a_d4_client_cannot_read_another_clients_order(client, world, paid_order):
    order = paid_order()
    for route in (f"{ORDERS}/{order.id}", f"{ORDERS}/{order.id}/pickup-qr"):
        response = client.get(route, headers=auth_header(world["bob"]))
        assert response.status_code == 404 and error_code(response) == "order_not_found"
    assert client.get(ORDERS, headers=auth_header(world["bob"])).json()["total"] == 0


def test_order_routes_require_a_client(client, world, paid_order):
    order = paid_order()
    assert client.get(ORDERS).status_code == 401
    assert client.get(f"{ORDERS}/{order.id}", headers=auth_header(world["clerk1"])).status_code == 403


def test_pagination_is_bounded(client, world):
    assert client.get(ORDERS, headers=auth_header(world["alice"]), params={"size": 51}).status_code == 422


# ---------------------------------------------------------------------------
# Préparation (A-INV-05)
# ---------------------------------------------------------------------------
def test_store_staff_sees_paid_orders_and_prepares_them(client, world, paid_order):
    order = paid_order()
    h = auth_header(world["clerk1"])
    listing = client.get(STAFF_ORDERS, headers=h, params={"store_id": str(world["s1"].id)}).json()
    assert listing["total"] == 1
    item = listing["items"][0]
    assert item["status"] == "paid" and item["customer"] == "Test G." and item["items"][0]["quantity"] == 2
    assert "email" not in json.dumps(listing)  # minimisation
    assert (
        client.post(f"{STAFF_ORDERS}/{order.id}/ready", headers=h).status_code == 409
    )  # pas encore préparée
    assert client.post(f"{STAFF_ORDERS}/{order.id}/prepare", headers=h).json()["status"] == "preparing"


def test_a_d4_staff_of_another_store_cannot_prepare_or_list(client, world, paid_order):
    order = paid_order()
    h2 = auth_header(world["clerk2"])
    assert client.post(f"{STAFF_ORDERS}/{order.id}/prepare", headers=h2).status_code == 403
    response = client.get(STAFF_ORDERS, headers=h2, params={"store_id": str(world["s1"].id)})
    assert response.status_code == 403 and error_code(response) == "store_access_denied"


# ---------------------------------------------------------------------------
# Code QR (A-PCK-01)
# ---------------------------------------------------------------------------
def test_qr_only_when_ready_and_identical_on_each_call(client, db, world, paid_order):
    order = paid_order()
    response = client.get(f"{ORDERS}/{order.id}/pickup-qr", headers=auth_header(world["alice"]))
    assert response.status_code == 409 and error_code(response) == "order_not_ready"
    ready(client, world, order)
    first, second = qr(client, world, order), qr(client, world, order)
    assert first == second
    db.expire_all()
    assert db.get(Order, order.id).pickup_token_hash == pickup_token.token_hash(first)


def test_qr_cannot_be_forged_or_modified(client, world, paid_order):
    order = paid_order()
    ready(client, world, order)
    token = qr(client, world, order)
    payload, signature = token.split(".")
    data = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
    data["s"] = str(world["s2"].id)  # tentative : changer le magasin
    forged = base64.urlsafe_b64encode(json.dumps(data).encode()).rstrip(b"=").decode() + "." + signature
    for bad in (forged, token[:-2] + "xx", "n'importe.quoi"):
        response = validate(client, world["clerk1"], world["s1"], token=bad)
        assert response.status_code == 400 and error_code(response) == "invalid_pickup_token"


def test_expired_token_is_refused():
    token = pickup_token.sign(uuid.uuid4(), uuid.uuid4(), datetime.now(UTC) - timedelta(seconds=1))
    with pytest.raises(pickup_token.PickupTokenError) as error:
        pickup_token.verify(token)
    assert error.value.code == "pickup_token_expired"


# ---------------------------------------------------------------------------
# Validation de la cueillette (A-PCK-02, A-PCK-03, RA-A-06)
# ---------------------------------------------------------------------------
def test_qr_pickup_records_clerk_time_and_converts_reservation_into_sale(client, db, world, paid_order):
    order = paid_order()
    ready(client, world, order)
    response = validate(client, world["clerk1"], world["s1"], token=qr(client, world, order))
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "picked_up" and body["staff_user_id"] == str(world["clerk1"].id)
    history = db.scalars(
        select(OrderStatusHistory).where(
            OrderStatusHistory.order_id == order.id, OrderStatusHistory.to_status == OrderStatus.PICKED_UP
        )
    ).one()
    assert history.actor_id == world["clerk1"].id
    db.expire_all()
    stock = db.get(Inventory, (world["drill"].id, world["s1"].id))
    assert (stock.on_hand, stock.reserved) == (8, 0)
    sale = db.scalars(
        select(StockMovement).where(StockMovement.order_id == order.id, StockMovement.type == "sale")
    ).one()
    assert (sale.quantity, sale.actor_id) == (-2, world["clerk1"].id)
    assert inventory_service.find_discrepancies(db) == []


def test_second_scan_fails(client, world, paid_order):
    order = paid_order()
    ready(client, world, order)
    token = qr(client, world, order)
    assert validate(client, world["clerk1"], world["s1"], token=token).status_code == 200
    again = validate(client, world["clerk1"], world["s1"], token=token)
    assert again.status_code == 409 and error_code(again) == "already_picked_up"


def test_order_of_another_store_is_refused_with_a_clear_message(client, db, world, paid_order, make_user):
    order = paid_order()
    ready(client, world, order)
    clerk_both = make_user(UserRole.CLERK, stores=[world["s2"]])
    response = validate(client, clerk_both, world["s2"], token=qr(client, world, order))
    assert response.status_code == 409 and error_code(response) == "wrong_store"
    assert "Saint-Jérôme" in response.json()["detail"]["message"]
    db.expire_all()
    assert db.get(Order, order.id).status == OrderStatus.READY_FOR_PICKUP


def test_clerk_cannot_validate_at_a_counter_outside_his_store(client, world, paid_order):
    order = paid_order()
    ready(client, world, order)
    response = validate(client, world["clerk1"], world["s2"], token=qr(client, world, order))
    assert response.status_code == 403 and error_code(response) == "store_access_denied"


def test_manual_entry_with_order_number_and_last_name(client, world, paid_order):
    order = paid_order()
    ready(client, world, order)
    wrong = validate(client, world["clerk1"], world["s1"], order_number=order.number, last_name="Tremblay")
    assert wrong.status_code == 404  # même message qu'un numéro inconnu
    ok = validate(
        client, world["clerk1"], world["s1"], order_number=order.number.lower(), last_name=" gagnon "
    )
    assert ok.status_code == 200 and ok.json()["status"] == "picked_up"


def test_not_ready_order_cannot_be_picked_up(client, world, paid_order):
    order = paid_order()
    response = validate(client, world["clerk1"], world["s1"], order_number=order.number, last_name="Gagnon")
    assert response.status_code == 409 and error_code(response) == "order_not_ready"


@pytest.mark.parametrize(
    "body",
    [
        {},
        {"token": "x" * 20, "order_number": "QL-1", "last_name": "A"},
        {"order_number": "QL-1"},
        {"token": "court"},
    ],
)
def test_invalid_validation_requests(client, world, body):
    assert validate(client, world["clerk1"], world["s1"], **body).status_code == 422


def test_simultaneous_scans_of_the_same_code_succeed_only_once(db, world, paid_order):
    order = paid_order()
    with TestClient(app, base_url="https://testserver") as c:
        ready(c, world, order)
        token = qr(c, world, order)
    start = Barrier(4)

    def scan(_):
        with TestClient(app, base_url="https://testserver") as c:
            start.wait()
            return validate(c, world["clerk1"], world["s1"], token=token).status_code

    with ThreadPoolExecutor(max_workers=4) as pool:
        statuses = sorted(pool.map(scan, range(4)))
    assert statuses == [200, 409, 409, 409]
    db.expire_all()
    stock = db.get(Inventory, (world["drill"].id, world["s1"].id))
    assert (stock.on_hand, stock.reserved) == (8, 0)  # 2 unités déduites UNE seule fois
    sales = db.scalars(
        select(StockMovement).where(StockMovement.order_id == order.id, StockMovement.type == "sale")
    ).all()
    assert [m.quantity for m in sales] == [-2]  # un seul mouvement de vente
    picked = db.scalars(
        select(OrderStatusHistory).where(
            OrderStatusHistory.order_id == order.id, OrderStatusHistory.to_status == OrderStatus.PICKED_UP
        )
    ).all()
    assert len(picked) == 1  # une seule transition vers picked_up
    assert inventory_service.find_discrepancies(db) == []


def test_lock_rereads_an_order_already_loaded_in_the_session(db, world, paid_order):
    """Non-régression : `get_for_update` relit la ligne verrouillée, même déjà chargée en mémoire."""
    from app.db.session import SessionLocal
    from app.repositories import order_repository

    order = paid_order()
    stale = db.get(Order, order.id)  # chargée AVANT la modification par une autre transaction
    with SessionLocal() as other:
        other.get(Order, order.id).status = OrderStatus.PREPARING
        other.commit()
    assert order_repository.get_for_update(db, stale.id).status == OrderStatus.PREPARING
    db.rollback()


@pytest.mark.parametrize("field", ["o", "s", "e"])
def test_any_modified_field_of_the_token_is_detected(field):
    """Résistance aux modifications non autorisées : changer UN champ signé invalide le jeton."""
    order_id, store_id = uuid.uuid4(), uuid.uuid4()
    token = pickup_token.sign(order_id, store_id, datetime.now(UTC) + timedelta(days=7))
    payload, signature = token.split(".")
    data = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
    data[field] = str(uuid.uuid4()) if field in ("o", "s") else data["e"] + 86400 * 365
    forged = base64.urlsafe_b64encode(json.dumps(data).encode()).rstrip(b"=").decode() + "." + signature
    with pytest.raises(pickup_token.PickupTokenError) as error:
        pickup_token.verify(forged)
    assert error.value.code == "invalid_pickup_token"


def test_token_signed_with_another_key_is_rejected(monkeypatch):
    """Un jeton signé avec une autre clé (p. ex. un autre déploiement) est refusé."""
    other = pickup_token.sign(uuid.uuid4(), uuid.uuid4(), datetime.now(UTC) + timedelta(days=1))
    monkeypatch.setattr(pickup_token, "_key", lambda: b"une-autre-cle-de-32-octets-minimum!!")
    with pytest.raises(pickup_token.PickupTokenError):
        pickup_token.verify(other)
