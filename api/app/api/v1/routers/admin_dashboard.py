"""Tableau de bord de l'administrateur : ventes, commandes et meilleurs produits RÉELS.

Réservé au rôle `admin` avec MFA (401 sans jeton, 403 pour tout autre rôle).
"""

import uuid

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import require_roles
from app.db.session import get_db
from app.models import UserRole
from app.schemas.admin_dashboard import AdminDashboardOut
from app.schemas.auth import ErrorResponse
from app.services import admin_dashboard_service

router = APIRouter(
    prefix="/admin",
    tags=["administration du catalogue"],
    dependencies=[Depends(require_roles(UserRole.ADMIN))],
    responses={
        401: {"model": ErrorResponse, "description": "Jeton absent, expiré ou invalide."},
        403: {"model": ErrorResponse, "description": "Rôle administrateur requis, ou MFA non complétée."},
        422: {"model": ErrorResponse, "description": "Paramètres invalides."},
    },
)


@router.get("/dashboard", response_model=AdminDashboardOut, summary="Tableau de bord (ventes réelles)")
def dashboard(
    days: int = Query(7, ge=1, le=92, description="Durée de la période, se terminant aujourd'hui."),
    store_id: list[uuid.UUID] | None = Query(
        None, description="Magasins à inclure (répéter le paramètre). Absent : tous les magasins."
    ),
    top: int = Query(5, ge=1, le=20, description="Nombre de meilleurs produits."),
    db: Session = Depends(get_db),
) -> dict:
    """Ventes nettes hors taxes par jour et par magasin, totaux comparés à la période précédente,
    commandes par statut et meilleurs produits. Une vente = commande `paid`, `preparing`,
    `ready_for_pickup` ou `picked_up`."""
    return admin_dashboard_service.build(db, days=days, store_ids=store_id, top=top)
