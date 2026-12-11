"""Routes des avis (A-CAT-05) et des suggestions « souvent achetés ensemble » (A-CAT-06)."""

import uuid
from typing import Literal

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.orm import Session

from app.api.deps import require_roles
from app.core.rate_limit import PUBLIC_READ_LIMIT, TOKEN_SUBMIT_LIMIT, limiter
from app.db.session import get_db
from app.models import ReviewStatus, User, UserRole
from app.schemas.auth import ErrorResponse
from app.schemas.common import DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, Page
from app.schemas.reviews import (
    ModerationReviewOut,
    RelatedProductOut,
    ReviewIn,
    ReviewPage,
    SubmittedReviewOut,
)
from app.services import review_service

ERRORS = {
    401: {"model": ErrorResponse, "description": "Jeton absent ou invalide."},
    403: {"model": ErrorResponse, "description": "Achat requis (`purchase_required`) ou rôle insuffisant."},
    404: {"model": ErrorResponse, "description": "Produit ou avis introuvable."},
    409: {"model": ErrorResponse, "description": "Avis déjà donné (`review_exists`)."},
}
PageParam = Query(1, ge=1)
SizeParam = Query(DEFAULT_PAGE_SIZE, ge=1, le=MAX_PAGE_SIZE)

router = APIRouter(prefix="/products", tags=["catalogue — avis et suggestions"], responses=ERRORS)
admin_router = APIRouter(
    prefix="/admin/reviews",
    tags=["administration — modération des avis"],
    dependencies=[Depends(require_roles(UserRole.ADMIN))],
    responses=ERRORS,
)


@router.get("/{product_id}/reviews", response_model=ReviewPage, summary="Avis publiés d'un produit")
@limiter.limit(PUBLIC_READ_LIMIT)
def product_reviews(
    request: Request,
    product_id: uuid.UUID,
    page: int = PageParam,
    size: int = SizeParam,
    db: Session = Depends(get_db),
) -> dict:
    """Avis approuvés seulement, du plus récent au plus ancien, avec la note moyenne."""
    return review_service.product_reviews(db, product_id, page=page, size=size)


@router.post(
    "/{product_id}/reviews",
    response_model=SubmittedReviewOut,
    status_code=status.HTTP_201_CREATED,
    summary="Donner mon avis",
)
@limiter.limit(TOKEN_SUBMIT_LIMIT)
def create_review(
    request: Request,
    product_id: uuid.UUID,
    body: ReviewIn,
    user: User = Depends(require_roles(UserRole.CLIENT)),
    db: Session = Depends(get_db),
) -> dict:
    """Client ayant récupéré une commande contenant ce produit; un avis par produit. L'avis est
    publié après la modération d'un administrateur."""
    return review_service.create_review(
        db, user, product_id, rating=body.rating, title=body.title, body=body.body, language=body.language
    )


@router.get(
    "/{product_id}/related", response_model=list[RelatedProductOut], summary="Souvent achetés ensemble"
)
@limiter.limit(PUBLIC_READ_LIMIT)
def related(request: Request, product_id: uuid.UUID, db: Session = Depends(get_db)) -> list[dict]:
    """Jusqu'à 4 produits achetés avec celui-ci dans au moins 2 commandes; liste vide sinon."""
    return review_service.bought_together(db, product_id)


@admin_router.get("", response_model=Page[ModerationReviewOut], summary="Avis à modérer")
def moderation_queue(
    review_status: ReviewStatus | None = Query(ReviewStatus.PENDING, alias="status"),
    page: int = PageParam,
    size: int = SizeParam,
    db: Session = Depends(get_db),
) -> dict:
    return review_service.list_for_moderation(db, status=review_status, page=page, size=size)


@admin_router.post(
    "/{review_id}/{decision}", response_model=ModerationReviewOut, summary="Publier ou refuser un avis"
)
def moderate(
    review_id: uuid.UUID,
    decision: Literal["approve", "reject"],
    user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> dict:
    return review_service.moderate(db, user, review_id, approve=decision == "approve")
