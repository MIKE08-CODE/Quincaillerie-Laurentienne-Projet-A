"""A-PRV-02 (exportation JSON) et A-PRV-03 (suppression du compte par anonymisation), Loi 25.

CA de A-PRV-03 : après suppression, connexion impossible et champs personnels anonymisés;
dossiers financiers intacts.
"""

import uuid

from sqlalchemy import select

from app.models import Consent, ConsentType, Order, OrderItem, OrderStatus, RefreshToken, User, UserRole
from tests.conftest import PASSWORD, auth_header, error_code

EXPORT = "/api/v1/auth/me/export"
DELETE = "/api/v1/auth/me/delete-request"
LOGIN = "/api/v1/auth/login"


def _order(db, user, store, product, status=OrderStatus.PICKED_UP) -> Order:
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
    db.add(
        OrderItem(
            order_id=order.id,
            product_id=product.id,
            quantity=1,
            unit_price_cents=1000,
            product_name_snapshot="Marteau 16 oz",
        )
    )
    db.commit()
    return order


def test_export_contains_personal_data_and_no_secret(client, db, make_user, make_store, make_product):
    user = make_user()
    db.add(Consent(user_id=user.id, type=ConsentType.MARKETING, version="1.0"))
    db.commit()
    _order(db, user, make_store(), make_product("MART-16"))

    response = client.get(EXPORT, headers=auth_header(user))

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["profile"]["email"] == user.email
    assert [c["type"] for c in body["consents"]] == ["marketing"]
    assert body["orders"][0]["total_cents"] == 1150
    assert body["orders"][0]["items"][0]["name"] == "Marteau 16 oz"
    text = response.text
    for secret in ("password_hash", "argon2", "mfa_secret", "token"):
        assert secret not in text


def test_export_requires_authentication(client):
    assert client.get(EXPORT).status_code == 401


def test_delete_anonymizes_keeps_orders_and_blocks_login(client, db, make_user, make_store, make_product):
    user = make_user(email="marie.gagnon@example.com")
    db.add(Consent(user_id=user.id, type=ConsentType.MARKETING, version="1.0"))
    db.commit()
    order = _order(db, user, make_store(), make_product("MART-16"))
    login = client.post(LOGIN, json={"email": "marie.gagnon@example.com", "password": PASSWORD})
    assert login.status_code == 200

    response = client.post(DELETE, headers=auth_header(user), json={"password": PASSWORD, "confirm": True})

    assert response.status_code == 204, response.text
    db.expire_all()
    stored = db.get(User, user.id)
    assert stored.anonymized_at is not None and not stored.is_active
    assert "gagnon" not in stored.email and stored.email.endswith("@anonyme.invalid")
    assert stored.first_name == "Client" and "Gagnon" not in stored.last_name
    # Dossiers financiers intacts : la commande reste, liée au compte anonymisé.
    kept = db.get(Order, order.id)
    assert kept is not None and kept.user_id == user.id and kept.total_cents == 1150
    # Sessions fermées, consentements retirés, connexion impossible (avec l'ancien courriel).
    assert all(t.revoked_at for t in db.scalars(select(RefreshToken).where(RefreshToken.user_id == user.id)))
    assert all(c.revoked_at for c in db.scalars(select(Consent).where(Consent.user_id == user.id)))
    relogin = client.post(LOGIN, json={"email": "marie.gagnon@example.com", "password": PASSWORD})
    assert relogin.status_code == 401
    # Le jeton d'accès déjà émis est refusé.
    assert client.get("/api/v1/auth/me", headers=auth_header(user)).status_code == 401


def test_delete_requires_password_and_confirmation(client, make_user):
    user = make_user()
    headers = auth_header(user)
    wrong = client.post(DELETE, headers=headers, json={"password": "pas le bon", "confirm": True})
    assert wrong.status_code == 400 and error_code(wrong) == "invalid_password"
    refused = client.post(DELETE, headers=headers, json={"password": PASSWORD, "confirm": False})
    assert refused.status_code == 422
    assert client.post(DELETE, headers=headers, json={"password": PASSWORD}).status_code == 422


def test_delete_refused_with_open_order(client, db, make_user, make_store, make_product):
    user = make_user()
    _order(db, user, make_store(), make_product("MART-16"), status=OrderStatus.PAID)

    response = client.post(DELETE, headers=auth_header(user), json={"password": PASSWORD, "confirm": True})

    assert response.status_code == 409 and error_code(response) == "open_orders"
    db.expire_all()
    assert db.get(User, user.id).anonymized_at is None


def test_staff_cannot_self_delete(client, make_user, make_store):
    clerk = make_user(UserRole.CLERK, stores=[make_store()])
    response = client.post(DELETE, headers=auth_header(clerk), json={"password": PASSWORD, "confirm": True})
    assert response.status_code == 403 and error_code(response) == "client_only"
