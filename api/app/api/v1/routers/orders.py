"""Routes /api/v1/orders/* (client) et /api/v1/staff/orders, /staff/pickups (personnel) — #74.

Client : suivi de SES commandes et code QR de cueillette (A-ORD-07, A-PCK-01, A-D4 : commande d'un
autre client → 404). Personnel : préparation (A-INV-05) et validation de la cueillette (A-PCK-02, 03),
limités au(x) magasin(s) du membre du personnel (A-D4 : autre magasin → 403).
"""

import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, Query, Request
from sqlalchemy.orm import Session

from app.api.deps import ensure_store_access, require_roles, require_store_access
from app.core import rate_limit
from app.core.config import get_settings
from app.core.errors import ServiceUnavailable, ValidationFailed
from app.core.rate_limit import limiter
from app.db.session import get_db
from app.models import OrderStatus, User, UserRole
from app.payments.stripe_client import StripeClient, StripeError
from app.schemas.auth import ErrorResponse
from app.schemas.common import DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, Page
from app.schemas.orders import (
    OrderDetailOut,
    OrderSummaryOut,
    PickupQrOut,
    PickupValidationIn,
    PickupValidationOut,
    StaffOrderOut,
    StaleOrderOut,
)
from app.services import order_cancel_service, order_notifications, order_service, staff_order_service

ERRORS = {
    401: {"model": ErrorResponse, "description": "Jeton absent, expiré ou invalide."},
    403: {
        "model": ErrorResponse,
        "description": "Rôle insuffisant, MFA requise ou magasin hors affectation.",
    },
    404: {"model": ErrorResponse, "description": "Commande introuvable (`order_not_found`)."},
    409: {"model": ErrorResponse, "description": "Statut incompatible, autre magasin ou déjà récupérée."},
}
PageParam = Query(1, ge=1)
SizeParam = Query(DEFAULT_PAGE_SIZE, ge=1, le=MAX_PAGE_SIZE)

clients = require_roles(UserRole.CLIENT)
staff = require_roles(UserRole.CLERK, UserRole.MANAGER, UserRole.ADMIN)
managers = require_roles(UserRole.MANAGER, UserRole.ADMIN)


def refunder():
    """Remboursement Stripe complet (mode test). Sans paiements configurés : None (rien à rembourser)."""
    settings = get_settings()
    if not settings.payments_enabled:
        return None
    client = StripeClient(settings.stripe_secret_key.get_secret_value())
    return lambda intent_id, key: client.refund(intent_id, idempotency_key=key)


def _cancel(db: Session, user: User, order_id: uuid.UUID, refund, background: BackgroundTasks):
    try:
        order = order_cancel_service.cancel(db, user, order_id, refund)
    except StripeError:
        raise ServiceUnavailable("stripe_unavailable", "Stripe est injoignable; réessayez.") from None
    background.add_task(order_notifications.send, "cancelled", order.id)
    return order


router = APIRouter(prefix="/orders", tags=["commandes"], responses=ERRORS)
staff_router = APIRouter(prefix="/staff", tags=["personnel — commandes et cueillette"], responses=ERRORS)


@router.get("", response_model=Page[OrderSummaryOut], summary="Mes commandes")
def my_orders(
    page: int = PageParam, size: int = SizeParam, user: User = Depends(clients), db: Session = Depends(get_db)
) -> dict:
    """Commandes du client connecté, de la plus récente à la plus ancienne (50 au plus par page)."""
    return order_service.list_orders(db, user, page=page, size=size)


@router.get("/{order_id}", response_model=OrderDetailOut, summary="Détail et suivi d'une commande")
def my_order(order_id: uuid.UUID, user: User = Depends(clients), db: Session = Depends(get_db)) -> dict:
    """Articles aux prix d'achat, taxes, statut et chronologie. La commande d'un autre client répond 404."""
    return order_service.get_order(db, user, order_id)


@router.get("/{order_id}/pickup-qr", response_model=PickupQrOut, summary="Code QR de cueillette")
def pickup_qr(order_id: uuid.UUID, user: User = Depends(clients), db: Session = Depends(get_db)) -> dict:
    """Jeton signé, **identique à chaque appel** (peut être gardé hors ligne). Seulement si la commande
    est `ready_for_pickup` (sinon 409 `order_not_ready`). Valable 7 jours, une seule fois, à son magasin."""
    return order_service.pickup_qr(db, user, order_id)


@router.post("/{order_id}/cancel", response_model=OrderDetailOut, summary="Annuler ma commande")
def cancel_my_order(
    order_id: uuid.UUID,
    background: BackgroundTasks,
    user: User = Depends(clients),
    db: Session = Depends(get_db),
    refund=Depends(refunder),
) -> dict:
    """Annulation par le client **avant la préparation** (état `paid`, A-ORD-09) : remboursement Stripe
    complet et stock libéré. Après le début de la préparation : 403 `transition_not_allowed`."""
    _cancel(db, user, order_id, refund, background)
    return order_service.get_order(db, user, order_id)


@staff_router.get("/orders", response_model=Page[StaffOrderOut], summary="Commandes du magasin à préparer")
def store_orders(
    store_id: uuid.UUID = Query(description="Magasin (de votre affectation)."),
    status: OrderStatus | None = Query(None, description="`paid`, `preparing` ou `ready_for_pickup`."),
    page: int = PageParam,
    size: int = SizeParam,
    user: User = Depends(require_store_access),
    db: Session = Depends(get_db),
) -> dict:
    """Commandes payées, en préparation ou prêtes du magasin, de la plus ancienne à la plus récente.

    Écran de préparation (A-INV-05)."""
    allowed = {OrderStatus.PAID, OrderStatus.PREPARING, OrderStatus.READY_FOR_PICKUP}
    if status is not None and status not in allowed:
        raise ValidationFailed("invalid_status_filter", "Filtre de statut non pris en charge.")
    return staff_order_service.list_store_orders(
        db, store_id, status=status.value if status else None, page=page, size=size
    )


def _advance(order_id: uuid.UUID, to: OrderStatus, user: User, db: Session) -> dict:
    order = staff_order_service.get_store_order(db, order_id)
    ensure_store_access(user, order.store_id)
    return staff_order_service.advance(db, user, order, to)


@staff_router.post(
    "/orders/{order_id}/prepare", response_model=StaffOrderOut, summary="Commencer la préparation"
)
def prepare(order_id: uuid.UUID, user: User = Depends(staff), db: Session = Depends(get_db)) -> dict:
    """`paid` → `preparing` (A-INV-05). Une autre transition répond 409."""
    return _advance(order_id, OrderStatus.PREPARING, user, db)


@staff_router.post("/orders/{order_id}/ready", response_model=StaffOrderOut, summary="Marquer prête")
def ready(
    order_id: uuid.UUID,
    background: BackgroundTasks,
    user: User = Depends(staff),
    db: Session = Depends(get_db),
) -> dict:
    """`preparing` → `ready_for_pickup` : le client peut afficher son code QR (A-PCK-01) et reçoit un
    courriel (A-ORD-08)."""
    result = _advance(order_id, OrderStatus.READY_FOR_PICKUP, user, db)
    background.add_task(order_notifications.send, "ready", order_id)
    return result


@staff_router.get(
    "/orders/stale", response_model=list[StaleOrderOut], summary="Commandes non récupérées depuis 7 jours"
)
def stale_orders(
    store_id: uuid.UUID = Query(description="Magasin (de votre affectation)."),
    user: User = Depends(require_store_access),
    db: Session = Depends(get_db),
) -> list[dict]:
    """Commandes prêtes depuis plus de 7 jours (A-PCK-04), de la plus ancienne à la plus récente."""
    return order_cancel_service.stale_orders(db, store_id)


@staff_router.post(
    "/orders/{order_id}/cancel", response_model=StaffOrderOut, summary="Annuler et rembourser (gérant)"
)
def cancel_store_order(
    order_id: uuid.UUID,
    background: BackgroundTasks,
    user: User = Depends(managers),
    db: Session = Depends(get_db),
    refund=Depends(refunder),
) -> dict:
    """Gérant : annule une commande payée, en préparation ou non récupérée (A-PCK-04). Remboursement
    Stripe complet, stock libéré, client prévenu par courriel."""
    order = staff_order_service.get_store_order(db, order_id)
    ensure_store_access(user, order.store_id)
    cancelled = _cancel(db, user, order_id, refund, background)
    return staff_order_service.staff_view(db, cancelled)


@staff_router.post("/pickups/validate", response_model=PickupValidationOut, summary="Valider une cueillette")
@limiter.limit(rate_limit.PICKUP_VALIDATE_LIMIT)
def validate_pickup(
    request: Request, body: PickupValidationIn, user: User = Depends(staff), db: Session = Depends(get_db)
) -> dict:
    """Lecture du code QR, ou saisie du numéro de commande et du nom de famille (A-PCK-02).

    - Commande d'un autre magasin → 409 `wrong_store`; déjà récupérée → 409 `already_picked_up`.
    - Code modifié ou falsifié → 400 `invalid_pickup_token`; expiré → 400 `pickup_token_expired`.
    - Succès : `picked_up`, commis et heure enregistrés; réservation convertie en vente (A-PCK-03).
    """
    ensure_store_access(user, body.store_id)
    return staff_order_service.validate_pickup(
        db, user, body.store_id, token=body.token, order_number=body.order_number, last_name=body.last_name
    )
