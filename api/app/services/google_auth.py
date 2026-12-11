"""Connexion avec Google (OAuth 2.0 / OpenID Connect) pour les CLIENTS (A-AUTH-08).

Flux « code d'autorisation » avec PKCE (S256), `state` et `nonce` :
1. `start` : URL d'autorisation Google + témoin signé de 10 minutes (state, nonce, vérificateur PKCE,
   consentement à la politique, page de retour). Rien n'est stocké en base.
2. `finish` : contrôle du `state`, échange du code (côté serveur, avec le secret du client), puis
   vérification COMPLÈTE du jeton d'identité : signature RS256 par les clés publiques de Google (JWKS),
   audience = notre identifiant client, émetteur Google, expiration, `nonce`, courriel vérifié.
3. Le compte client correspondant au courriel est ouvert, ou créé (consentement horodaté, Loi 25). Un
   compte du PERSONNEL n'est jamais ouvert ainsi : mot de passe et MFA obligatoires (A-AUTH-06).

Aucune nouvelle dépendance : PyJWT (déjà utilisé) vérifie les signatures; urllib fait l'échange.
"""

import base64
import hashlib
import json
import secrets
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

import jwt

from app.core import security
from app.core.config import Settings, get_settings
from app.core.errors import AppError, Forbidden, ServiceUnavailable
from app.models import Consent, ConsentType, User, UserRole
from app.repositories import user_repository

AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"  # noqa: S105 — adresse publique, pas un secret
JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs"
ISSUERS = ("https://accounts.google.com", "accounts.google.com")
FLOW_TTL = timedelta(minutes=10)
TIMEOUT_SECONDS = 15
_jwks_client: jwt.PyJWKClient | None = None


class GoogleAuthError(AppError):
    status_code = 400


@dataclass(frozen=True)
class GoogleIdentity:
    email: str
    given_name: str
    family_name: str


def _require_config(settings: Settings) -> tuple[str, str, str]:
    if not (settings.google_client_id and settings.google_client_secret and settings.google_redirect_uri):
        raise ServiceUnavailable("google_unavailable", "La connexion avec Google n'est pas activée.")
    return (
        settings.google_client_id,
        settings.google_client_secret.get_secret_value(),
        settings.google_redirect_uri,
    )


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def safe_return_path(path: str | None) -> str:
    """Chemin relatif du site seulement (aucune redirection ouverte vers un autre domaine)."""
    if path and path.startswith("/") and not path.startswith("//") and "\\" not in path and len(path) <= 200:
        return path
    return "/compte"


def start(*, accept_privacy_policy: bool, return_path: str | None) -> tuple[str, str]:
    """Renvoie (URL d'autorisation Google, témoin signé du flux)."""
    settings = get_settings()
    client_id, _, redirect_uri = _require_config(settings)
    state, nonce, verifier = (secrets.token_urlsafe(32) for _ in range(3))
    challenge = _b64(hashlib.sha256(verifier.encode()).digest())
    flow = jwt.encode(
        {
            "state": state,
            "nonce": nonce,
            "verifier": verifier,
            "consent": accept_privacy_policy,
            "return": safe_return_path(return_path),
            "exp": datetime.now(UTC) + FLOW_TTL,
            "purpose": "google_oauth",
        },
        settings.secret_key.get_secret_value(),
        algorithm="HS256",
    )
    query = urllib.parse.urlencode(
        {
            "client_id": client_id,
            "redirect_uri": redirect_uri,
            "response_type": "code",
            "scope": "openid email profile",
            "state": state,
            "nonce": nonce,
            "code_challenge": challenge,
            "code_challenge_method": "S256",
            "prompt": "select_account",
        }
    )
    return f"{AUTHORIZE_URL}?{query}", flow


def read_flow(cookie: str | None, state: str) -> dict:
    if not cookie:
        raise GoogleAuthError("google_flow_missing", "Session de connexion Google absente ou expirée.")
    try:
        flow = jwt.decode(cookie, get_settings().secret_key.get_secret_value(), algorithms=["HS256"])
    except jwt.PyJWTError:
        raise GoogleAuthError(
            "google_flow_missing", "Session de connexion Google absente ou expirée."
        ) from None
    if flow.get("purpose") != "google_oauth" or not secrets.compare_digest(str(flow.get("state")), state):
        raise GoogleAuthError("google_state_mismatch", "Réponse de Google inattendue (state).")
    return flow


def _exchange(code: str, verifier: str) -> str:
    client_id, client_secret, redirect_uri = _require_config(get_settings())
    data = urllib.parse.urlencode(
        {
            "code": code,
            "client_id": client_id,
            "client_secret": client_secret,
            "redirect_uri": redirect_uri,
            "grant_type": "authorization_code",
            "code_verifier": verifier,
        }
    ).encode()
    request = urllib.request.Request(TOKEN_URL, data=data, method="POST")  # noqa: S310 — URL https fixe
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:  # noqa: S310  # nosec B310
            payload = json.load(response)
    except urllib.error.HTTPError:
        raise GoogleAuthError("google_code_rejected", "Google a refusé le code d'autorisation.") from None
    except (urllib.error.URLError, TimeoutError, OSError):
        raise ServiceUnavailable("google_unavailable", "Google est injoignable; réessayez.") from None
    token = payload.get("id_token")
    if not isinstance(token, str):
        raise GoogleAuthError("google_token_invalid", "Réponse de Google invalide.")
    return token


def _signing_key(token: str):
    global _jwks_client
    if _jwks_client is None:
        _jwks_client = jwt.PyJWKClient(JWKS_URL, cache_keys=True)
    try:
        return _jwks_client.get_signing_key_from_jwt(token).key
    except jwt.PyJWKClientError:
        raise ServiceUnavailable("google_unavailable", "Clés de Google indisponibles; réessayez.") from None


def verify_id_token(token: str, nonce: str, *, key=None) -> GoogleIdentity:
    settings = get_settings()
    try:
        claims = jwt.decode(
            token,
            key if key is not None else _signing_key(token),
            algorithms=["RS256"],
            audience=settings.google_client_id,
            options={"require": ["exp", "iat", "iss", "aud", "sub"]},
        )
    except jwt.PyJWTError:
        raise GoogleAuthError("google_token_invalid", "Jeton d'identité Google invalide.") from None
    if claims.get("iss") not in ISSUERS:
        raise GoogleAuthError("google_token_invalid", "Émetteur du jeton inattendu.")
    if not secrets.compare_digest(str(claims.get("nonce", "")), nonce):
        raise GoogleAuthError("google_token_invalid", "Jeton d'identité rejoué ou inattendu (nonce).")
    if claims.get("email_verified") is not True or not claims.get("email"):
        raise GoogleAuthError("google_email_unverified", "Le courriel Google n'est pas vérifié.")
    return GoogleIdentity(
        email=str(claims["email"]).strip().lower(),
        given_name=str(claims.get("given_name") or "Client")[:100],
        family_name=str(claims.get("family_name") or "Google")[:100],
    )


def sign_in(db, identity: GoogleIdentity, *, consent: bool) -> User:
    """Compte client correspondant au courriel vérifié par Google, créé au besoin. Ne valide pas."""
    user = user_repository.get_by_email(db, identity.email, for_update=True)
    now = datetime.now(UTC)
    if user is not None:
        if user.role != UserRole.CLIENT:
            raise Forbidden("staff_password_required", "Le personnel se connecte avec mot de passe et MFA.")
        if not user.is_active:
            raise Forbidden("account_disabled", "Ce compte est désactivé.")
        if user.email_verified_at is None:
            user.email_verified_at = now  # Google atteste la propriété du courriel
        return user
    if not consent:
        raise GoogleAuthError(
            "privacy_consent_required", "Acceptez la politique de confidentialité pour créer votre compte."
        )
    user = User(
        email=identity.email,
        # Aucun mot de passe connu : empreinte d'un secret aléatoire jeté aussitôt.
        password_hash=security.hash_password(secrets.token_urlsafe(32)),
        role=UserRole.CLIENT,
        first_name=identity.given_name,
        last_name=identity.family_name,
        language="fr",
        email_verified_at=now,
        is_active=True,
    )
    db.add(user)
    db.flush()
    user_repository.add_consent(
        db,
        Consent(user_id=user.id, type=ConsentType.PRIVACY, version=get_settings().privacy_policy_version),
    )
    return user


def finish(db, *, code: str, state: str, cookie: str | None) -> tuple[User, str]:
    """Contrôle le retour de Google et renvoie (client, page de retour). Ne valide pas la transaction."""
    flow = read_flow(cookie, state)
    identity = verify_id_token(_exchange(code, flow["verifier"]), flow["nonce"])
    return sign_in(db, identity, consent=bool(flow.get("consent"))), flow["return"]
