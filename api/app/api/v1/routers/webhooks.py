"""Route POST /api/v1/webhooks/stripe (A-ORD-05, A-ORD-06, défi A-D3).

- Le corps BRUT est lu tel quel : la signature porte sur les octets exacts reçus.
- Signature absente, invalide ou trop ancienne → 400 `invalid_signature` (A-ORD-05 : « un webhook falsifié
  sans signature valide est rejeté »). Aucune information sur la cause précise n'est renvoyée.
- Paiements non configurés (pas de secret de webhook) → 503.
- Événement déjà traité → 200 (Stripe ne doit pas le renvoyer), sans nouvel effet (A-ORD-06).
"""

import json
import logging

from fastapi import APIRouter, BackgroundTasks, Request
from starlette.concurrency import run_in_threadpool

from app.core.config import get_settings
from app.core.errors import AppError, PayloadTooLarge, ServiceUnavailable
from app.db.session import SessionLocal
from app.payments.stripe_client import SignatureError, StripeClient, StripeError, verify_signature
from app.schemas.auth import ErrorResponse
from app.services import order_notifications, payment_service

logger = logging.getLogger("app.payments")
router = APIRouter(prefix="/webhooks", tags=["paiements"])
MAX_WEBHOOK_BYTES = 64 * 1024


class InvalidSignature(AppError):
    status_code = 400


@router.post(
    "/stripe",
    summary="Webhook Stripe (mode test)",
    responses={
        400: {"model": ErrorResponse, "description": "Signature absente ou invalide (`invalid_signature`)."},
        413: {"model": ErrorResponse, "description": "Corps trop volumineux."},
        503: {"model": ErrorResponse, "description": "Paiements non configurés ou Stripe injoignable."},
    },
)
async def stripe_webhook(request: Request, background: BackgroundTasks) -> dict:
    """Réservé à Stripe : confirme les paiements. Le navigateur du client ne confirme jamais un paiement."""
    settings = get_settings()
    if settings.stripe_webhook_secret is None:
        raise ServiceUnavailable("payments_unavailable", "Les paiements ne sont pas encore activés.")
    payload = await request.body()
    if len(payload) > MAX_WEBHOOK_BYTES:
        raise PayloadTooLarge("payload_too_large", "Corps du webhook trop volumineux.")
    try:
        verify_signature(
            payload,
            request.headers.get("stripe-signature"),
            settings.stripe_webhook_secret.get_secret_value(),
        )
        event = json.loads(payload)
    except (SignatureError, ValueError):
        logger.warning("stripe.webhook refusé : signature ou contenu invalide")
        raise InvalidSignature("invalid_signature", "Webhook refusé.") from None

    client = (
        StripeClient(settings.stripe_secret_key.get_secret_value()) if settings.stripe_secret_key else None
    )
    # Base de données synchrone : exécutée hors de la boucle d'événements.
    outcome = await run_in_threadpool(_process, event, client)
    if outcome == "paid":
        # Courriel de confirmation (A-ORD-08), envoyé après la réponse : Stripe n'attend pas le fournisseur.
        intent_id = ((event.get("data") or {}).get("object") or {}).get("id")
        background.add_task(order_notifications.send_for_payment_intent, str(intent_id))
    return {"received": True, "outcome": outcome}


def _process(event: dict, client: StripeClient | None) -> str:
    with SessionLocal() as db:
        try:
            return payment_service.handle_event(db, event, client)
        except ValueError:
            db.rollback()
            raise InvalidSignature("invalid_signature", "Webhook refusé.") from None
        except StripeError:
            db.rollback()
            raise ServiceUnavailable("stripe_unavailable", "Stripe est injoignable; réessayez.") from None
