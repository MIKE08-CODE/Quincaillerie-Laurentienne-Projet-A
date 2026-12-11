"""Routes du personnel pour les opérations de stock L3 (A-INV-03, A-INV-04, A-INV-06, A-INV-07).

Aucune logique métier ici (ENF-11). Personnel seulement, MFA exigée; chaque magasin n'est accessible
qu'au personnel qui y est affecté (défi A-D4), l'administrateur ayant accès à tous.
"""

import uuid
from typing import Literal

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.api.deps import ensure_store_access, require_roles, require_store_access
from app.api.v1.routers.checkout import stripe_client
from app.db.session import get_db
from app.models import OperationStatus, User, UserRole
from app.schemas.auth import ErrorResponse
from app.schemas.common import DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, Page
from app.schemas.stock_ops import AdjustmentIn, AdjustmentOut, ReturnIn, ReturnOut, TransferIn, TransferOut
from app.services import stock_ops_service

router = APIRouter(
    prefix="/staff",
    tags=["personnel — opérations de stock"],
    responses={
        401: {"model": ErrorResponse, "description": "Jeton absent, expiré ou invalide."},
        403: {
            "model": ErrorResponse,
            "description": "Rôle insuffisant ou magasin hors de votre affectation.",
        },
        404: {"model": ErrorResponse, "description": "Magasin, produit, commande ou opération introuvable."},
        409: {"model": ErrorResponse, "description": "Opération déjà traitée (`already_decided`)."},
        422: {"model": ErrorResponse, "description": "Données invalides ou stock insuffisant."},
    },
)

staff = require_roles(UserRole.CLERK, UserRole.MANAGER, UserRole.ADMIN)
managers = require_roles(UserRole.MANAGER, UserRole.ADMIN)
PageParam = Query(1, ge=1)
SizeParam = Query(DEFAULT_PAGE_SIZE, ge=1, le=MAX_PAGE_SIZE)


# --- Ajustements (A-INV-03) ----------------------------------------------------------------------
@router.post(
    "/inventory/adjustments",
    response_model=AdjustmentOut,
    status_code=status.HTTP_201_CREATED,
    summary="Déclarer un ajustement de stock",
)
def create_adjustment(body: AdjustmentIn, user: User = Depends(staff), db: Session = Depends(get_db)) -> dict:
    """Perte, bris ou correction d'inventaire, avec motif obligatoire.

    Au-delà de **20 unités ou 500 $**, l'ajustement d'un commis reste `pending` jusqu'à l'approbation
    d'un gérant; sinon il est `applied` immédiatement (mouvement `adjustment` du grand livre).
    """
    ensure_store_access(user, body.store_id)
    return stock_ops_service.create_adjustment(
        db,
        user,
        store_id=body.store_id,
        product_id=body.product_id,
        quantity=body.quantity,
        reason=body.reason,
        note=body.note,
    )


@router.get("/inventory/adjustments", response_model=Page[AdjustmentOut], summary="Ajustements du magasin")
def list_adjustments(
    store_id: uuid.UUID,
    adjustment_status: OperationStatus | None = Query(None, alias="status"),
    page: int = PageParam,
    size: int = SizeParam,
    user: User = Depends(require_store_access),
    db: Session = Depends(get_db),
) -> dict:
    return stock_ops_service.list_adjustments(db, store_id, status=adjustment_status, page=page, size=size)


@router.post(
    "/inventory/adjustments/{adjustment_id}/{decision}",
    response_model=AdjustmentOut,
    summary="Approuver ou refuser un ajustement (gérant)",
)
def decide_adjustment(
    adjustment_id: uuid.UUID,
    decision: Literal["approve", "reject"],
    user: User = Depends(managers),
    db: Session = Depends(get_db),
) -> dict:
    return stock_ops_service.decide_adjustment(db, user, adjustment_id, approve=decision == "approve")


# --- Stock faible (A-INV-04) ---------------------------------------------------------------------
@router.get(
    "/inventory/low-stock.csv",
    summary="Exporter le stock faible en CSV",
    response_class=Response,
    responses={200: {"content": {"text/csv": {}}, "description": "Articles sous le seuil ou en rupture."}},
)
def low_stock_csv(
    store_id: uuid.UUID, user: User = Depends(require_store_access), db: Session = Depends(get_db)
) -> Response:
    """Articles dont la quantité disponible est au seuil de réapprovisionnement ou en dessous (A-INV-04)."""
    content = stock_ops_service.low_stock_csv(db, store_id)
    return Response(
        content="﻿" + content,  # BOM : Excel ouvre le fichier en UTF-8 (accents)
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="stock-faible-{store_id}.csv"'},
    )


# --- Transferts (A-INV-07) -----------------------------------------------------------------------
@router.post(
    "/inventory/transfers",
    response_model=TransferOut,
    status_code=status.HTTP_201_CREATED,
    summary="Demander un transfert entre magasins (gérant du magasin destinataire)",
)
def request_transfer(body: TransferIn, user: User = Depends(managers), db: Session = Depends(get_db)) -> dict:
    return stock_ops_service.request_transfer(
        db,
        user,
        from_store_id=body.from_store_id,
        to_store_id=body.to_store_id,
        product_id=body.product_id,
        quantity=body.quantity,
        note=body.note,
    )


@router.get("/inventory/transfers", response_model=Page[TransferOut], summary="Transferts du magasin")
def list_transfers(
    store_id: uuid.UUID,
    transfer_status: OperationStatus | None = Query(None, alias="status"),
    page: int = PageParam,
    size: int = SizeParam,
    user: User = Depends(require_store_access),
    db: Session = Depends(get_db),
) -> dict:
    """Transferts envoyés ou reçus par le magasin, du plus récent au plus ancien."""
    return stock_ops_service.list_transfers(db, store_id, status=transfer_status, page=page, size=size)


@router.post(
    "/inventory/transfers/{transfer_id}/{decision}",
    response_model=TransferOut,
    summary="Confirmer, refuser ou annuler un transfert",
)
def decide_transfer(
    transfer_id: uuid.UUID,
    decision: Literal["confirm", "reject", "cancel"],
    user: User = Depends(managers),
    db: Session = Depends(get_db),
) -> dict:
    """`confirm` et `reject` : gérant du magasin d'origine. `cancel` : gérant du magasin destinataire.
    La confirmation écrit `transfer_out` à l'origine et `transfer_in` à destination, ensemble."""
    return stock_ops_service.decide_transfer(db, user, transfer_id, decision)


# --- Retours (A-INV-06) --------------------------------------------------------------------------
def _refunder(client=Depends(stripe_client)):
    def refund(intent_id: str, amount_cents: int, key: str) -> dict:
        return client.refund(intent_id, idempotency_key=key, amount_cents=amount_cents)

    return refund


@router.post(
    "/returns",
    response_model=ReturnOut,
    status_code=status.HTTP_201_CREATED,
    summary="Enregistrer un retour d'articles",
    responses={503: {"model": ErrorResponse, "description": "Paiements non configurés."}},
)
def create_return(
    body: ReturnIn,
    user: User = Depends(staff),
    db: Session = Depends(get_db),
    refund=Depends(_refunder),
) -> dict:
    """Retour d'une commande cueillie dans ce magasin depuis **30 jours** au plus (A-INV-06).

    - Le numéro de commande sert de preuve d'achat; les quantités sont limitées à celles achetées.
    - Les articles revendables sont remis en stock (mouvement `return`); les autres non.
    - Remboursement Stripe partiel, au prorata (remise et taxes comprises).
    """
    ensure_store_access(user, body.store_id)
    return stock_ops_service.create_return(
        db,
        user,
        store_id=body.store_id,
        order_number=body.order_number,
        lines=[(line.product_id, line.quantity, line.resellable) for line in body.lines],
        reason=body.reason,
        refund=refund,
    )
