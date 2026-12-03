"""Jeton de cueillette signé (A-PCK-01, RA-A-06; #74).

Format : `<charge utile en base64url>.<signature HMAC-SHA256 en base64url>`, avec la charge utile
`{"o": identifiant de commande, "s": identifiant du magasin, "e": expiration (secondes Unix)}`.

- Infalsifiable : toute modification de la charge utile invalide la signature (vérifiée à temps constant).
- DÉTERMINISTE : l'expiration est dérivée de l'heure du passage à `ready_for_pickup` (+ 7 jours, A-PCK-04),
  donc chaque appel renvoie le même jeton — le code QR mis en cache sur le téléphone reste valable.
- Clé dédiée DÉRIVÉE de SECRET_KEY (séparation de domaine) : aucun nouveau secret à configurer, et un jeton
  de cueillette ne peut jamais servir de jeton d'accès.
- Le jeton ne suffit pas : la validation exige aussi le statut `ready_for_pickup` et le bon magasin; une
  fois la commande `picked_up`, le même jeton est refusé (usage unique, RA-A-06).
"""

import base64
import hashlib
import hmac
import json
import time
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from app.core.config import get_settings

PICKUP_VALIDITY = timedelta(days=7)


class PickupTokenError(ValueError):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code


@dataclass(frozen=True)
class PickupClaims:
    order_id: uuid.UUID
    store_id: uuid.UUID
    expires_at: datetime


def _key() -> bytes:
    secret = get_settings().secret_key.get_secret_value().encode()
    return hmac.new(secret, b"quincaillerie-laurentienne/pickup-token/v1", hashlib.sha256).digest()


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def _unb64(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def expiry_for(ready_at: datetime) -> datetime:
    return (ready_at + PICKUP_VALIDITY).astimezone(UTC).replace(microsecond=0)


def sign(order_id: uuid.UUID, store_id: uuid.UUID, expires_at: datetime) -> str:
    payload = json.dumps(
        {"o": str(order_id), "s": str(store_id), "e": int(expires_at.timestamp())}, separators=(",", ":")
    ).encode()
    signature = hmac.new(_key(), payload, hashlib.sha256).digest()
    return f"{_b64(payload)}.{_b64(signature)}"


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def verify(token: str, *, now: float | None = None) -> PickupClaims:
    """Vérifie la signature puis l'expiration. Lève PickupTokenError (`invalid_pickup_token` ou
    `pickup_token_expired`), sans jamais indiquer quelle partie est fausse."""
    try:
        payload_part, signature_part = token.split(".")
        payload, signature = _unb64(payload_part), _unb64(signature_part)
    except (ValueError, TypeError):
        raise PickupTokenError("invalid_pickup_token", "Code de cueillette invalide.") from None
    expected = hmac.new(_key(), payload, hashlib.sha256).digest()
    if not hmac.compare_digest(expected, signature):
        raise PickupTokenError("invalid_pickup_token", "Code de cueillette invalide.")
    try:
        data = json.loads(payload)
        claims = PickupClaims(
            uuid.UUID(data["o"]), uuid.UUID(data["s"]), datetime.fromtimestamp(int(data["e"]), tz=UTC)
        )
    except (ValueError, KeyError, TypeError):
        raise PickupTokenError("invalid_pickup_token", "Code de cueillette invalide.") from None
    if (time.time() if now is None else now) > claims.expires_at.timestamp():
        raise PickupTokenError("pickup_token_expired", "Ce code de cueillette a expiré.")
    return claims
