"""Routes /admin/staff (A-ADM-02) et /admin/audit (A-ADM-04), réservées aux ADMINISTRATEURS avec MFA."""

import uuid
from datetime import datetime

from fastapi import APIRouter, BackgroundTasks, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.api.deps import require_roles
from app.db.session import get_db
from app.models import User, UserRole
from app.schemas.admin import AuditEventOut, StaffCreate, StaffOut, StaffUpdate
from app.schemas.auth import ErrorResponse
from app.schemas.common import DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, Page
from app.services import audit_service, staff_admin_service

admin = require_roles(UserRole.ADMIN)
router = APIRouter(
    prefix="/admin",
    tags=["administration — personnel et audit"],
    dependencies=[Depends(admin)],
    responses={
        401: {"model": ErrorResponse, "description": "Jeton absent, expiré ou invalide."},
        403: {"model": ErrorResponse, "description": "Rôle administrateur requis, ou action sur soi-même."},
        404: {"model": ErrorResponse, "description": "Compte ou magasin introuvable."},
        409: {"model": ErrorResponse, "description": "Courriel déjà utilisé (`email_taken`)."},
        422: {"model": ErrorResponse, "description": "Données invalides."},
    },
)
PageParam = Query(1, ge=1)
SizeParam = Query(DEFAULT_PAGE_SIZE, ge=1, le=MAX_PAGE_SIZE)


@router.get("/staff", response_model=Page[StaffOut], summary="Comptes du personnel")
def list_staff(
    role: UserRole | None = Query(None),
    store_id: uuid.UUID | None = Query(None),
    is_active: bool | None = Query(None),
    q: str | None = Query(None, min_length=1, max_length=100, description="Courriel, prénom ou nom."),
    page: int = PageParam,
    size: int = SizeParam,
    db: Session = Depends(get_db),
) -> dict:
    return staff_admin_service.list_staff(
        db, role=role, store_id=store_id, is_active=is_active, q=q, page=page, size=size
    )


@router.post(
    "/staff", response_model=StaffOut, status_code=status.HTTP_201_CREATED, summary="Créer un compte"
)
def create_staff(
    body: StaffCreate,
    background: BackgroundTasks,
    user: User = Depends(admin),
    db: Session = Depends(get_db),
) -> dict:
    """Crée le compte avec son rôle et ses magasins; un lien (usage unique) lui permet de définir son mot
    de passe. La MFA lui sera demandée à la première connexion (personnel)."""
    return staff_admin_service.create_staff(
        db,
        user,
        background.add_task,
        email=body.email,
        first_name=body.first_name,
        last_name=body.last_name,
        language=body.language,
        role=body.role,
        store_ids=body.store_ids,
    )


@router.get("/staff/{user_id}", response_model=StaffOut, summary="Détail d'un compte")
def get_staff(user_id: uuid.UUID, db: Session = Depends(get_db)) -> dict:
    return staff_admin_service.get_staff(db, user_id)


@router.patch("/staff/{user_id}", response_model=StaffOut, summary="Changer le rôle, les magasins ou le nom")
def update_staff(
    user_id: uuid.UUID, body: StaffUpdate, user: User = Depends(admin), db: Session = Depends(get_db)
) -> dict:
    """Un changement de rôle ou de magasins ferme les sessions ouvertes de la personne."""
    return staff_admin_service.update_staff(
        db,
        user,
        user_id,
        role=body.role,
        store_ids=body.store_ids,
        first_name=body.first_name,
        last_name=body.last_name,
    )


@router.post("/staff/{user_id}/deactivate", response_model=StaffOut, summary="Désactiver un compte")
def deactivate_staff(user_id: uuid.UUID, user: User = Depends(admin), db: Session = Depends(get_db)) -> dict:
    """Connexion impossible et sessions fermées; le compte et son historique sont conservés."""
    return staff_admin_service.set_active(db, user, user_id, active=False)


@router.post("/staff/{user_id}/reactivate", response_model=StaffOut, summary="Réactiver un compte")
def reactivate_staff(user_id: uuid.UUID, user: User = Depends(admin), db: Session = Depends(get_db)) -> dict:
    return staff_admin_service.set_active(db, user, user_id, active=True)


@router.post(
    "/staff/{user_id}/invite", status_code=status.HTTP_204_NO_CONTENT, summary="Renvoyer le lien d'invitation"
)
def resend_invitation(
    user_id: uuid.UUID, background: BackgroundTasks, db: Session = Depends(get_db)
) -> Response:
    staff_admin_service.resend_invitation(db, background.add_task, user_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/audit", response_model=Page[AuditEventOut], summary="Journal d'audit")
def audit(
    action: str | None = Query(None, max_length=50, description="p. ex. `price_changed`, `role_changed`."),
    actor_id: uuid.UUID | None = Query(None),
    target_type: str | None = Query(None, max_length=30, description="`user`, `product`, `inventory`…"),
    target_id: uuid.UUID | None = Query(None),
    since: datetime | None = Query(None, description="Depuis (inclus), ISO 8601."),
    until: datetime | None = Query(None, description="Jusqu'à (exclu), ISO 8601."),
    page: int = PageParam,
    size: int = SizeParam,
    db: Session = Depends(get_db),
) -> dict:
    """Qui a modifié des prix, des rôles, des comptes ou du stock, et quand (A-ADM-04), du plus récent
    au plus ancien."""
    return audit_service.list_events(
        db,
        action=action,
        actor_id=actor_id,
        target_type=target_type,
        target_id=target_id,
        since=since,
        until=until,
        page=page,
        size=size,
    )
