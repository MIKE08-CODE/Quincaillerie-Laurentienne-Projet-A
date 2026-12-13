"""Routes /admin/promotions et /admin/promo-codes (A-ORD-10), réservées aux administrateurs avec MFA."""

import uuid

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import require_roles
from app.core.errors import Conflict, NotFound
from app.db.session import get_db
from app.models import Category, Product, PromoCode, Promotion, UserRole
from app.schemas.auth import ErrorResponse
from app.schemas.promotions import PromoCodeIn, PromoCodeOut, PromotionIn, PromotionOut
from app.services import promo_codes

router = APIRouter(
    prefix="/admin",
    tags=["administration — promotions"],
    dependencies=[Depends(require_roles(UserRole.ADMIN))],
    responses={
        401: {"model": ErrorResponse, "description": "Jeton absent ou invalide."},
        403: {"model": ErrorResponse, "description": "Rôle administrateur et MFA requis."},
        404: {"model": ErrorResponse, "description": "Produit, catégorie ou code introuvable."},
        409: {"model": ErrorResponse, "description": "Code déjà existant (`promo_code_taken`)."},
        422: {"model": ErrorResponse, "description": "Données invalides."},
    },
)


@router.get("/promotions", response_model=list[PromotionOut], summary="Promotions automatiques")
def list_promotions(db: Session = Depends(get_db)) -> list[Promotion]:
    return list(db.scalars(select(Promotion).order_by(Promotion.starts_at.desc())))


@router.post(
    "/promotions",
    response_model=PromotionOut,
    status_code=status.HTTP_201_CREATED,
    summary="Créer une promotion",
)
def create_promotion(body: PromotionIn, db: Session = Depends(get_db)) -> Promotion:
    """Pourcentage ou montant par unité, sur un produit ou une catégorie, entre deux dates. La meilleure offre
    s'applique, sans cumul (prix recalculés par le serveur au paiement)."""
    if body.product_id and db.get(Product, body.product_id) is None:
        raise NotFound("product_not_found", "Produit introuvable.")
    if body.category_id and db.get(Category, body.category_id) is None:
        raise NotFound("category_not_found", "Catégorie introuvable.")
    promotion = Promotion(**body.model_dump())
    db.add(promotion)
    db.commit()
    db.refresh(promotion)
    return promotion


@router.delete("/promotions/{promotion_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Retirer")
def delete_promotion(promotion_id: uuid.UUID, db: Session = Depends(get_db)) -> Response:
    promotion = db.get(Promotion, promotion_id)
    if promotion is None:
        raise NotFound("promotion_not_found", "Promotion introuvable.")
    db.delete(promotion)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/promo-codes", response_model=list[PromoCodeOut], summary="Codes promotionnels")
def list_codes(db: Session = Depends(get_db)) -> list[PromoCode]:
    return list(db.scalars(select(PromoCode).order_by(PromoCode.created_at.desc())))


@router.post(
    "/promo-codes", response_model=PromoCodeOut, status_code=status.HTTP_201_CREATED, summary="Créer un code"
)
def create_code(body: PromoCodeIn, db: Session = Depends(get_db)) -> PromoCode:
    """Remise sur la commande (après les promotions automatiques), limitée à `max_uses` utilisations."""
    values = body.model_dump()
    values["code"] = promo_codes.normalize(values["code"])
    code = PromoCode(**values)
    db.add(code)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise Conflict("promo_code_taken", "Ce code existe déjà.") from None
    db.refresh(code)
    return code


@router.post("/promo-codes/{code_id}/deactivate", response_model=PromoCodeOut, summary="Désactiver un code")
def deactivate_code(code_id: uuid.UUID, db: Session = Depends(get_db)) -> PromoCode:
    code = db.get(PromoCode, code_id)
    if code is None:
        raise NotFound("promo_code_not_found", "Code introuvable.")
    code.is_active = False
    db.commit()
    db.refresh(code)
    return code
