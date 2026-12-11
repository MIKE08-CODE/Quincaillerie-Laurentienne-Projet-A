"""#183 : gestion du personnel (A-ADM-02) et journal d'audit (A-ADM-04)."""

import time

import pytest

from app.models import UserRole
from app.services import email_service
from tests.conftest import PASSWORD, auth_header, error_code, last_email_token

STAFF = "/api/v1/admin/staff"
AUDIT = "/api/v1/admin/audit"
LOGIN = "/api/v1/auth/login"
RESET = "/api/v1/auth/password/reset"
NEW_PASSWORD = "Marteau-Clou-Vis-2026!"


@pytest.fixture
def stores(make_store):
    return make_store("Saint-Jérôme"), make_store("Mont-Tremblant")


@pytest.fixture
def admin(make_user):
    return make_user(UserRole.ADMIN)


def create(client, admin, **body):
    payload = {"email": "julie.roy@example.com", "first_name": "Julie", "last_name": "Roy", "role": "clerk"}
    return client.post(STAFF, headers=auth_header(admin), json=payload | body)


def test_admin_creates_a_clerk_who_sets_a_password_with_the_invitation(client, admin, stores):
    email_service.outbox.clear()
    response = create(client, admin, store_ids=[str(stores[0].id)])
    assert response.status_code == 201
    body = response.json()
    assert body["role"] == "clerk" and body["store_ids"] == [str(stores[0].id)] and body["is_active"]
    assert body["email"] == "julie.roy@example.com" and "password" not in str(body)

    token = last_email_token()
    assert client.post(RESET, json={"token": token, "new_password": NEW_PASSWORD}).status_code == 200
    login = client.post(LOGIN, json={"email": "julie.roy@example.com", "password": NEW_PASSWORD})
    assert login.status_code == 200  # étape MFA ou configuration MFA du personnel

    duplicate = create(client, admin, email="JULIE.ROY@example.com", store_ids=[str(stores[0].id)])
    assert duplicate.status_code == 409 and error_code(duplicate) == "email_taken"


def test_store_assignment_rules(client, admin, stores):
    missing = create(client, admin, role="manager")
    assert missing.status_code == 422 and error_code(missing) == "store_required"
    unknown = create(client, admin, store_ids=["00000000-0000-4000-8000-000000000000"])
    assert unknown.status_code == 404
    assert create(client, admin, role="client", store_ids=[str(stores[0].id)]).status_code == 422
    assert create(client, admin, email="admin2@example.com", role="admin").status_code == 201


def test_only_admins_manage_staff(client, make_user, stores):
    manager = make_user(UserRole.MANAGER, stores=[stores[0]])
    assert client.get(STAFF, headers=auth_header(manager)).status_code == 403
    assert client.get(STAFF, headers=auth_header(make_user(UserRole.ADMIN), mfa=False)).status_code == 403
    assert client.get(AUDIT, headers=auth_header(manager)).status_code == 403


def test_role_change_closes_sessions_and_is_audited(client, admin, make_user, stores):
    clerk = make_user(UserRole.CLERK, stores=[stores[0]])
    old_token = auth_header(clerk)
    assert client.get("/api/v1/auth/me", headers=old_token).status_code == 200
    time.sleep(1.1)  # `iat` est à la seconde : le jeton doit être antérieur au changement
    response = client.patch(
        f"{STAFF}/{clerk.id}",
        headers=auth_header(admin),
        json={"role": "manager", "store_ids": [str(stores[1].id)]},
    )
    assert response.status_code == 200
    assert response.json()["role"] == "manager" and response.json()["store_ids"] == [str(stores[1].id)]
    assert client.get("/api/v1/auth/me", headers=old_token).status_code == 401  # nouveaux droits imposés

    events = client.get(AUDIT, headers=auth_header(admin), params={"target_id": str(clerk.id)}).json()
    actions = {e["action"]: e for e in events["items"]}
    assert actions["role_changed"]["details"] == {"before": "clerk", "after": "manager"}
    assert actions["role_changed"]["actor_id"] == str(admin.id) and actions["role_changed"]["actor_name"]
    assert actions["stores_changed"]["details"]["after"] == [str(stores[1].id)]


def test_deactivation_keeps_the_account_and_blocks_login(client, admin, make_user, stores):
    clerk = make_user(UserRole.CLERK, stores=[stores[0]])
    response = client.post(f"{STAFF}/{clerk.id}/deactivate", headers=auth_header(admin))
    assert response.status_code == 200 and response.json()["is_active"] is False
    assert client.post(LOGIN, json={"email": clerk.email, "password": PASSWORD}).status_code in (401, 403)
    assert client.get(f"{STAFF}/{clerk.id}", headers=auth_header(admin)).status_code == 200  # conservé
    listed = client.get(STAFF, headers=auth_header(admin), params={"is_active": "false"}).json()
    assert [s["id"] for s in listed["items"]] == [str(clerk.id)]
    assert client.post(f"{STAFF}/{clerk.id}/reactivate", headers=auth_header(admin)).json()["is_active"]


def test_admin_cannot_lock_themself_out(client, admin):
    own = client.post(f"{STAFF}/{admin.id}/deactivate", headers=auth_header(admin))
    assert own.status_code == 403 and error_code(own) == "cannot_deactivate_self"
    demote = client.patch(f"{STAFF}/{admin.id}", headers=auth_header(admin), json={"role": "clerk"})
    assert demote.status_code == 403 and error_code(demote) == "cannot_change_own_role"


def test_clients_are_not_staff(client, admin, make_user):
    customer = make_user(UserRole.CLIENT)
    assert client.get(f"{STAFF}/{customer.id}", headers=auth_header(admin)).status_code == 404
    assert client.post(f"{STAFF}/{customer.id}/deactivate", headers=auth_header(admin)).status_code == 404


def test_price_change_is_audited_and_filterable(client, admin, make_product):
    product = make_product("PERC-18V", price_cents=12999)
    headers = auth_header(admin)
    assert (
        client.patch(
            f"/api/v1/admin/products/{product.id}", headers=headers, json={"price_cents": 11999}
        ).status_code
        == 200
    )
    client.patch(f"/api/v1/admin/products/{product.id}", headers=headers, json={"name_fr": "Perceuse 18 V"})
    events = client.get(AUDIT, headers=headers, params={"action": "price_changed"}).json()
    assert events["total"] == 1
    event = events["items"][0]
    assert event["target_type"] == "product" and event["target_id"] == str(product.id)
    assert event["details"] == {"sku": "PERC-18V", "before": 12999, "after": 11999}
    others = client.get(AUDIT, headers=headers, params={"action": "product_updated"}).json()
    assert others["items"][0]["details"]["fields"] == ["name_fr"]
    future = client.get(AUDIT, headers=headers, params={"since": "2999-01-01T00:00:00Z"}).json()
    assert future["total"] == 0
