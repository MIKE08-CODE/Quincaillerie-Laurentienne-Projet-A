"""Stripe en mode test : vérification de signature des webhooks et appels à l'API REST (ADR-012).

- `verify_signature` applique le schéma documenté par Stripe : en-tête `Stripe-Signature: t=<horodatage>,
  v1=<signature>[,v1=…]`, signature = HMAC-SHA256(secret du webhook, "<t>.<corps brut>") en hexadécimal,
  comparaison à temps constant, horodatage refusé au-delà de 5 minutes (protection contre le rejeu).
- `StripeClient` appelle l'API REST avec la bibliothèque standard (comme Brevo et Cloudinary), une clé
  d'idempotence à chaque écriture, et refuse toute clé autre que `sk_test_` (aucun paiement réel, A.2.2).
Aucune clé ni signature n'apparaît dans les messages d'erreur ou les journaux.
"""

import hashlib
import hmac
import json
import logging
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass

logger = logging.getLogger("app.payments")

TOLERANCE_SECONDS = 300
API_BASE = "https://api.stripe.com/v1"
TIMEOUT_SECONDS = 20


class SignatureError(ValueError):
    """Webhook refusé : signature absente, mal formée, invalide ou trop ancienne."""


class StripeError(RuntimeError):
    """Échec d'un appel à Stripe (réseau, refus). Sans secret dans le message."""


def verify_signature(payload: bytes, header: str | None, secret: str, *, now: float | None = None) -> None:
    if not header:
        raise SignatureError("En-tête Stripe-Signature absent.")
    timestamp, signatures = None, []
    for part in header.split(","):
        key, _, value = part.strip().partition("=")
        if key == "t":
            timestamp = value
        elif key == "v1" and value:
            signatures.append(value)
    if timestamp is None or not timestamp.isdigit() or not signatures:
        raise SignatureError("En-tête Stripe-Signature mal formé.")
    current = time.time() if now is None else now
    if abs(current - int(timestamp)) > TOLERANCE_SECONDS:
        raise SignatureError("Horodatage du webhook hors de la tolérance de 5 minutes.")
    expected = hmac.new(secret.encode(), timestamp.encode() + b"." + payload, hashlib.sha256).hexdigest()
    if not any(hmac.compare_digest(expected, candidate) for candidate in signatures):
        raise SignatureError("Signature du webhook invalide.")


@dataclass(frozen=True)
class PaymentIntent:
    id: str
    client_secret: str


class StripeClient:
    def __init__(self, secret_key: str) -> None:
        if not secret_key.startswith("sk_test_"):
            raise ValueError("Seule une clé Stripe de TEST (sk_test_…) est acceptée.")
        self._key = secret_key

    def _post(self, path: str, data: dict, idempotency_key: str) -> dict:
        request = urllib.request.Request(  # noqa: S310 — URL https fixe de Stripe
            f"{API_BASE}{path}",
            data=urllib.parse.urlencode(data).encode(),
            method="POST",
            headers={
                "Authorization": f"Bearer {self._key}",
                "Content-Type": "application/x-www-form-urlencoded",
                "Idempotency-Key": idempotency_key,
            },
        )
        try:
            with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:  # noqa: S310  # nosec B310
                return json.load(response)
        except urllib.error.HTTPError as error:
            logger.warning("stripe échec HTTP %s sur %s", error.code, path)
            raise StripeError(f"Stripe a répondu {error.code}.") from None
        except (urllib.error.URLError, TimeoutError, OSError):
            logger.warning("stripe injoignable sur %s", path)
            raise StripeError("Stripe est injoignable.") from None

    def create_payment_intent(
        self, *, amount_cents: int, order_id: str, idempotency_key: str
    ) -> PaymentIntent:
        payload = self._post(
            "/payment_intents",
            {
                "amount": amount_cents,
                "currency": "cad",
                "automatic_payment_methods[enabled]": "true",
                "metadata[order_id]": order_id,
            },
            idempotency_key,
        )
        return PaymentIntent(id=payload["id"], client_secret=payload["client_secret"])

    def cancel_payment_intent(self, payment_intent_id: str, *, idempotency_key: str) -> dict:
        return self._post(
            f"/payment_intents/{urllib.parse.quote(payment_intent_id)}/cancel", {}, idempotency_key
        )

    def refund(
        self, payment_intent_id: str, *, idempotency_key: str, amount_cents: int | None = None
    ) -> dict:
        """Rembourse tout le paiement, ou seulement `amount_cents` (retour partiel, A-INV-06)."""
        params: dict[str, str | int] = {"payment_intent": payment_intent_id}
        if amount_cents is not None:
            params["amount"] = amount_cents
        return self._post("/refunds", params, idempotency_key)
