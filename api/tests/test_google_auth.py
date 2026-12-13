"""A-AUTH-08 (#206) : connexion avec Google — aucune donnée réelle : clés RSA générées pour le test,
point d'échange de Google simulé, identifiant client fictif."""

import json
import urllib.parse
from datetime import UTC, datetime, timedelta
from io import BytesIO

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from sqlalchemy import select

from app.core.config import get_settings
from app.models import Consent, User, UserRole
from app.services import google_auth

CLIENT_ID = "client-fictif.apps.googleusercontent.com"
START = "/api/v1/auth/google/start"
CALLBACK = "/api/v1/auth/google/callback"
KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
OTHER_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)


@pytest.fixture(autouse=True)
def google_settings(monkeypatch):
    monkeypatch.setenv("GOOGLE_CLIENT_ID", CLIENT_ID)
    monkeypatch.setenv("GOOGLE_CLIENT_SECRET", "secret-fictif")
    monkeypatch.setenv("GOOGLE_REDIRECT_URI", "https://api.example.test/api/v1/auth/google/callback")
    get_settings.cache_clear()
    monkeypatch.setattr(google_auth, "_signing_key", lambda token: KEY.public_key())
    yield
    get_settings.cache_clear()


def id_token(
    nonce,
    *,
    email="marie@example.com",
    verified=True,
    key=KEY,
    aud=CLIENT_ID,
    iss="https://accounts.google.com",
):
    now = datetime.now(UTC)
    claims = {
        "iss": iss,
        "aud": aud,
        "sub": "1234567890",
        "iat": now,
        "exp": now + timedelta(minutes=5),
        "nonce": nonce,
        "email": email,
        "email_verified": verified,
        "given_name": "Marie",
        "family_name": "Gagnon",
    }
    return jwt.encode(claims, key, algorithm="RS256")


class FakeResponse(BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


def start(client, consent=True):
    response = client.get(
        START, params={"accept_privacy_policy": consent, "retour": "/commandes"}, follow_redirects=False
    )
    assert response.status_code == 302
    query = dict(urllib.parse.parse_qsl(urllib.parse.urlparse(response.headers["location"]).query))
    return query


def finish(client, monkeypatch, query, token_factory, state=None):
    seen = {}

    def fake_urlopen(request, timeout):
        seen["body"] = dict(urllib.parse.parse_qsl(request.data.decode()))
        return FakeResponse(json.dumps({"id_token": token_factory(query["nonce"])}).encode())

    monkeypatch.setattr(google_auth.urllib.request, "urlopen", fake_urlopen)
    response = client.get(
        CALLBACK, params={"code": "code-fictif", "state": state or query["state"]}, follow_redirects=False
    )
    return response, seen


def test_start_uses_pkce_state_nonce_and_a_signed_short_lived_cookie(client):
    query = start(client)
    assert query["client_id"] == CLIENT_ID and query["code_challenge_method"] == "S256"
    assert query["scope"] == "openid email profile" and len(query["state"]) > 30 and len(query["nonce"]) > 30
    assert "ql_google_flow" in client.cookies


def test_new_client_is_created_with_consent_and_signed_in(client, db, monkeypatch):
    query = start(client)
    response, seen = finish(client, monkeypatch, query, lambda nonce: id_token(nonce))
    assert response.status_code == 302 and response.headers["location"].endswith("/commandes")
    assert "ql_refresh" in response.headers.get("set-cookie", "")
    assert seen["body"]["code_verifier"] and seen["body"]["grant_type"] == "authorization_code"
    user = db.scalar(select(User).where(User.email == "marie@example.com"))
    assert user.role == UserRole.CLIENT and user.email_verified_at is not None
    assert db.scalar(select(Consent).where(Consent.user_id == user.id)) is not None
    refreshed = client.post("/api/v1/auth/refresh")
    assert refreshed.status_code == 200 and refreshed.json()["access_token"]


@pytest.mark.parametrize(
    ("factory", "code"),
    [
        (lambda n: id_token(n, key=OTHER_KEY), "google_token_invalid"),  # signature falsifiée
        (lambda n: id_token(n, aud="autre-client"), "google_token_invalid"),
        (lambda n: id_token(n, iss="https://pirate.example"), "google_token_invalid"),
        (lambda n: id_token("autre-nonce"), "google_token_invalid"),  # rejeu
        (lambda n: id_token(n, verified=False), "google_email_unverified"),
    ],
)
def test_invalid_identity_tokens_are_refused(client, db, monkeypatch, factory, code):
    response, _ = finish(client, monkeypatch, start(client), factory)
    assert response.headers["location"].endswith(f"/connexion?google={code}")
    assert db.scalar(select(User).where(User.email == "marie@example.com")) is None


def test_state_mismatch_missing_consent_and_staff_are_refused(client, db, monkeypatch, make_user):
    response, _ = finish(client, monkeypatch, start(client), lambda n: id_token(n), state="falsifie")
    assert response.headers["location"].endswith("google=google_state_mismatch")
    response, _ = finish(client, monkeypatch, start(client, consent=False), lambda n: id_token(n))
    assert response.headers["location"].endswith("google=privacy_consent_required")
    make_user(UserRole.MANAGER, email="gerant@example.com")
    response, _ = finish(
        client, monkeypatch, start(client), lambda n: id_token(n, email="gerant@example.com")
    )
    assert response.headers["location"].endswith("google=staff_password_required")


def test_open_redirects_are_neutralised():
    for path in ("https://pirate.example", "//pirate.example", "/\\\\pirate", None):
        assert google_auth.safe_return_path(path) == "/compte"
    assert google_auth.safe_return_path("/commandes") == "/commandes"


def test_disabled_without_credentials(client, monkeypatch):
    monkeypatch.delenv("GOOGLE_CLIENT_ID")
    get_settings.cache_clear()
    response = client.get(START, follow_redirects=False)
    assert response.status_code == 503 and response.json()["detail"]["code"] == "google_unavailable"
