"""Sélection des promotions automatiques actives pour les lignes du panier."""

from collections import defaultdict
from datetime import datetime
from uuid import UUID

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.models import CartItem, Product, Promotion


def _unit_discount(price_cents: int, promotion: Promotion) -> int:
    if promotion.percent_bps is not None:
        # Un point de base vaut 0,01 %. Arrondi au cent, demie vers le haut.
        return (price_cents * promotion.percent_bps + 5_000) // 10_000
    return min(price_cents, promotion.discount_cents or 0)


def active_discount(db: Session, rows: list[tuple[CartItem, Product]], *, now: datetime) -> int:
    """Applique la meilleure remise par unité et ne cumule pas les offres."""
    product_ids = {product.id for _, product in rows}
    category_ids = {product.category_id for _, product in rows if product.category_id is not None}
    promotions = db.scalars(
        select(Promotion).where(
            Promotion.starts_at <= now,
            Promotion.ends_at > now,
            or_(Promotion.product_id.in_(product_ids), Promotion.category_id.in_(category_ids)),
        )
    )
    per_product: dict[UUID, list[Promotion]] = defaultdict(list)
    per_category: dict[UUID, list[Promotion]] = defaultdict(list)
    for promotion in promotions:
        if promotion.product_id is not None:
            per_product[promotion.product_id].append(promotion)
        elif promotion.category_id is not None:
            per_category[promotion.category_id].append(promotion)

    discount = 0
    for item, product in rows:
        offers = [*per_product[product.id], *per_category.get(product.category_id, ())]
        best = max((_unit_discount(product.price_cents, offer) for offer in offers), default=0)
        discount += best * item.quantity
    return discount
