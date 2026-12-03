"""Routes /api/v1/staff/inventory/* : stock du magasin et réception (A-INV-01, A-INV-02, défi A-D4).

Aucune logique métier ici (ENF-11). Contrôles d'accès :
- personnel seulement (commis, gérant, administrateur), MFA exigée (`get_current_user`);
- le commis et le gérant n'agissent que sur LEUR magasin (403 `store_access_denied`, défi A-D4);
- la réception est réservée au GÉRANT et à l'administrateur (A-INV-02, A.3).
"""

import uuid
from typing import Literal

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.api.deps import ensure_store_access, require_roles, require_store_access
from app.db.session import get_db
from app.models import StockMovementType, User, UserRole
from app.schemas.auth import ErrorResponse
from app.schemas.common import DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, Page
from app.schemas.staff_inventory import (
    InventoryItemOut,
    InventoryReceiveIn,
    ReconciliationOut,
    StockMovementBatchOut,
    StockMovementOut,
)
from app.services import staff_inventory_service

router = APIRouter(
    prefix="/staff/inventory",
    tags=["personnel — stock"],
    responses={
        401: {"model": ErrorResponse, "description": "Jeton absent, expiré ou invalide."},
        403: {
            "model": ErrorResponse,
            "description": "Rôle insuffisant (`insufficient_role`), MFA requise (`mfa_required`) ou magasin "
            "hors de votre affectation (`store_access_denied`).",
        },
        404: {"model": ErrorResponse, "description": "Magasin ou produit introuvable."},
        422: {"model": ErrorResponse, "description": "Données invalides."},
    },
)

StoreParam = Query(
    description="Magasin (doit faire partie de votre affectation, sauf pour l'administrateur)."
)
PageParam = Query(1, ge=1, description="Numéro de page (à partir de 1).")
SizeParam = Query(DEFAULT_PAGE_SIZE, ge=1, le=MAX_PAGE_SIZE, description="Éléments par page (50 au maximum).")
managers = require_roles(UserRole.MANAGER, UserRole.ADMIN)


@router.get("", response_model=Page[InventoryItemOut], summary="Stock du magasin")
def list_inventory(
    store_id: uuid.UUID = StoreParam,
    q: str | None = Query(None, min_length=1, max_length=100, description="Recherche dans le SKU ou le nom."),
    stock_status: Literal["in_stock", "low_stock", "out_of_stock"] | None = Query(
        None, alias="status", description="Filtre par statut de disponibilité."
    ),
    page: int = PageParam,
    size: int = SizeParam,
    user: User = Depends(require_store_access),
    db: Session = Depends(get_db),
) -> dict:
    """Quantités en main, réservées et disponibles par produit, triées par SKU (A-INV-01).

    Réservé au personnel du magasin : les quantités ne sont jamais montrées aux clients (A-CAT-02).
    """
    return staff_inventory_service.list_inventory(
        db, store_id, q=q, status=stock_status, page=page, size=size
    )


@router.get("/movements", response_model=Page[StockMovementOut], summary="Mouvements de stock du magasin")
def list_movements(
    store_id: uuid.UUID = StoreParam,
    product_id: uuid.UUID | None = Query(None, description="Limiter à un produit."),
    movement_type: StockMovementType | None = Query(None, alias="type", description="Limiter à un type."),
    page: int = PageParam,
    size: int = SizeParam,
    user: User = Depends(require_store_access),
    db: Session = Depends(get_db),
) -> dict:
    """Grand livre du magasin, du plus récent au plus ancien : type, quantité signée, motif, auteur, heure.

    Piste d'audit d'A-INV-01 : chaque changement de quantité y figure.
    """
    return staff_inventory_service.list_movements(
        db,
        store_id,
        product_id=product_id,
        movement_type=movement_type.value if movement_type else None,
        page=page,
        size=size,
    )


@router.get(
    "/reconciliation", response_model=ReconciliationOut, summary="Vérifier le stock contre le grand livre"
)
def reconciliation(
    store_id: uuid.UUID = StoreParam,
    user: User = Depends(require_store_access),
    db: Session = Depends(get_db),
) -> dict:
    """Requête de vérification d'A-INV-01 : `consistent` vaut `true` si chaque stock courant égale la
    somme de ses mouvements physiques."""
    return staff_inventory_service.reconciliation(db, store_id)


@router.post(
    "/receive",
    response_model=StockMovementBatchOut,
    status_code=status.HTTP_201_CREATED,
    summary="Réception de marchandises",
    responses={409: {"model": ErrorResponse, "description": "Bordereau déjà reçu (`duplicate_receipt`)."}},
)
def receive(body: InventoryReceiveIn, user: User = Depends(managers), db: Session = Depends(get_db)) -> dict:
    """Le gérant saisit les quantités reçues d'un bordereau (A-INV-02).

    - **Tout ou rien** : un produit inconnu (404) ou retiré du catalogue (422) annule toute la réception.
    - Chaque ligne devient un mouvement `receipt` du grand livre, avec l'auteur et l'heure.
    - Un même `reference` ne peut être reçu qu'une fois par magasin (409), même en double envoi simultané.
    """
    ensure_store_access(user, body.store_id)
    lines = [(line.product_id, line.quantity) for line in body.lines]
    return staff_inventory_service.receive(db, user, body.store_id, lines, body.reference)
