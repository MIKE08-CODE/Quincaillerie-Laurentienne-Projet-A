"""Route POST /api/v1/checkout (A-ORD-03 à A-ORD-05; #73) — commune au web et au mobile.

Client au courriel vérifié seulement. Aucun corps n'est accepté : tout vient du panier côté serveur et des
prix en base (A-D2). Réponse : la commande `pending_payment`, ses montants et le `client_secret` du
PaymentIntent (Stripe.js sur le web, PaymentSheet sur le mobile). La commande n'est PAYÉE qu'à la réception
du webhook signé (A-ORD-05), jamais au retour du navigateur.
"""

from uuid import UUID

from fastapi import APIRouter, Depends, Header, Query, Request, status
from sqlalchemy.orm import Session

from app.api.deps import require_verified_email
from app.core import rate_limit
from app.core.config import get_settings
from app.core.errors import Forbidden, ServiceUnavailable
from app.core.rate_limit import limiter
from app.db.session import get_db
from app.models import User, UserRole
from app.payments.stripe_client import StripeClient
from app.schemas.auth import ErrorResponse
from app.schemas.checkout import CheckoutOut
from app.services import checkout_service

router = APIRouter(prefix="/checkout", tags=["paiements"])


def stripe_client() -> StripeClient:
    settings = get_settings()
    if not settings.payments_enabled:
        raise ServiceUnavailable("payments_unavailable", "Les paiements ne sont pas encore activés.")
    return StripeClient(settings.stripe_secret_key.get_secret_value())


@router.post(
    "",
    response_model=CheckoutOut,
    status_code=status.HTTP_201_CREATED,
    summary="Payer le panier (réservation du stock + intention de paiement)",
    responses={
        401: {"model": ErrorResponse, "description": "Jeton absent ou invalide."},
        403: {
            "model": ErrorResponse,
            "description": "Courriel non vérifié (`email_not_verified`) ou personnel.",
        },
        409: {
            "model": ErrorResponse,
            "description": "Stock insuffisant dans le magasin (`insufficient_stock`).",
        },
        422: {"model": ErrorResponse, "description": "Panier vide, magasin non choisi ou produit retiré."},
        429: {"model": ErrorResponse, "description": "Trop de tentatives."},
        503: {"model": ErrorResponse, "description": "Paiements non activés ou Stripe indisponible."},
    },
)
@limiter.limit(rate_limit.CHECKOUT_LIMIT)
def checkout(
    request: Request,
    user: User = Depends(require_verified_email),
    db: Session = Depends(get_db),
    client: StripeClient = Depends(stripe_client),
    idempotency_key: UUID | None = Header(default=None),
    promo_code: str | None = Query(
        None, min_length=3, max_length=30, description="Code promotionnel (A-ORD-10), facultatif."
    ),
) -> dict:
    """Recalcule les prix et les taxes, réserve le stock pendant **15 minutes** et crée le paiement.

    Stock insuffisant pour un seul article → 409, et rien n'est réservé. Le client paie ensuite avec le
    `client_secret`; sans paiement dans les 15 minutes, la commande expire et le stock est libéré.
    """
    if user.role != UserRole.CLIENT:
        raise Forbidden("insufficient_role", "Le paiement est réservé aux comptes clients.")
    return checkout_service.start_checkout(
        db,
        user,
        client,
        publishable_key=get_settings().stripe_publishable_key,
        checkout_key=str(idempotency_key) if idempotency_key else None,
        promo_code=promo_code,
    )
