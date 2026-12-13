"""Avis (A-CAT-05) et suggestions « souvent achetés ensemble » (A-CAT-06).

Avis :
- seul un client qui a RÉCUPÉRÉ une commande contenant le produit peut donner son avis (un par produit);
- l'avis reste `pending` (invisible) jusqu'à la décision de l'administrateur;
- le texte est conservé tel quel, sans HTML interprété : les clients l'affichent comme du texte
  (React et WPF échappent), et les caractères de contrôle sont retirés à l'entrée.
- seuls le prénom et l'initiale du nom de l'auteur sont publiés (minimisation, Loi 25).

Suggestions : cooccurrence dans les commandes payées. Un produit n'est suggéré que s'il a été acheté
avec le produit consulté dans au moins `MIN_SUPPORT` commandes distinctes : sans données suffisantes,
la liste est vide plutôt que trompeuse.
"""

import re
import uuid
from datetime import UTC, datetime

from sqlalchemy import and_, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, aliased

from app.core.errors import Conflict, Forbidden, NotFound
from app.models import Order, OrderItem, OrderStatus, Product, ProductReview, ReviewStatus, User
from app.repositories.staff_inventory_repository import page as paginate
from app.services import catalog_service

MIN_SUPPORT = 2
MAX_SUGGESTIONS = 4
PURCHASED = (OrderStatus.PAID, OrderStatus.PREPARING, OrderStatus.READY_FOR_PICKUP, OrderStatus.PICKED_UP)
_CONTROL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


def _clean(text: str) -> str:
    return _CONTROL.sub("", text).strip()


def _public(review: ProductReview, author: User) -> dict:
    return {
        "id": review.id,
        "rating": review.rating,
        "title": review.title,
        "body": review.body,
        "language": review.language,
        "author": f"{author.first_name} {author.last_name[:1]}.",
        "created_at": review.created_at,
    }


def _admin(review: ProductReview, author: User, product: Product) -> dict:
    return _public(review, author) | {
        "product_id": product.id,
        "sku": product.sku,
        "status": review.status,
        "moderated_at": review.moderated_at,
    }


def create_review(
    db: Session, user: User, product_id: uuid.UUID, *, rating: int, title: str, body: str, language: str
) -> dict:
    catalog_service.get_product(db, product_id)
    bought = db.scalar(
        select(func.count())
        .select_from(OrderItem)
        .join(Order, Order.id == OrderItem.order_id)
        .where(
            Order.user_id == user.id,
            Order.status == OrderStatus.PICKED_UP,
            OrderItem.product_id == product_id,
        )
    )
    if not bought:
        raise Forbidden("purchase_required", "Seul un client ayant récupéré ce produit peut donner son avis.")
    review = ProductReview(
        product_id=product_id,
        user_id=user.id,
        rating=rating,
        title=_clean(title),
        body=_clean(body),
        language=language,
        status=ReviewStatus.PENDING,
    )
    db.add(review)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise Conflict("review_exists", "Vous avez déjà donné votre avis sur ce produit.") from None
    db.refresh(review)
    return _public(review, user) | {"status": review.status}


def product_reviews(db: Session, product_id: uuid.UUID, *, page: int, size: int) -> dict:
    catalog_service.get_product(db, product_id)
    approved = and_(ProductReview.product_id == product_id, ProductReview.status == ReviewStatus.APPROVED)
    count, average = db.execute(select(func.count(), func.avg(ProductReview.rating)).where(approved)).one()
    stmt = select(ProductReview, User).join(User, User.id == ProductReview.user_id).where(approved)
    rows, total = paginate(db, stmt, (ProductReview.created_at.desc(), ProductReview.id), page, size)
    return {
        "items": [_public(r, u) for r, u in rows],
        "total": total,
        "page": page,
        "size": size,
        "average_rating": round(float(average), 1) if average is not None else None,
        "review_count": count,
    }


def list_for_moderation(db: Session, *, status: ReviewStatus | None, page: int, size: int) -> dict:
    stmt = (
        select(ProductReview, User, Product)
        .join(User, User.id == ProductReview.user_id)
        .join(Product, Product.id == ProductReview.product_id)
    )
    if status is not None:
        stmt = stmt.where(ProductReview.status == status)
    rows, total = paginate(db, stmt, (ProductReview.created_at, ProductReview.id), page, size)
    return {"items": [_admin(r, u, p) for r, u, p in rows], "total": total, "page": page, "size": size}


def moderate(db: Session, admin: User, review_id: uuid.UUID, *, approve: bool) -> dict:
    review = db.get(ProductReview, review_id)
    if review is None:
        raise NotFound("review_not_found", "Avis introuvable.")
    review.status = ReviewStatus.APPROVED if approve else ReviewStatus.REJECTED
    review.moderated_by = admin.id
    review.moderated_at = datetime.now(UTC)
    db.commit()
    db.refresh(review)
    return _admin(review, db.get(User, review.user_id), db.get(Product, review.product_id))


def bought_together(db: Session, product_id: uuid.UUID) -> list[dict]:
    """Produits achetés avec `product_id` dans au moins `MIN_SUPPORT` commandes distinctes."""
    catalog_service.get_product(db, product_id)
    other = aliased(OrderItem)
    support = func.count(func.distinct(OrderItem.order_id)).label("support")
    pairs = (
        select(other.product_id.label("product_id"), support)
        .select_from(OrderItem)
        .join(other, and_(other.order_id == OrderItem.order_id, other.product_id != OrderItem.product_id))
        .join(Order, Order.id == OrderItem.order_id)
        .where(OrderItem.product_id == product_id, Order.status.in_(PURCHASED))
        .group_by(other.product_id)
        .having(support >= MIN_SUPPORT)
        .subquery()
    )
    rows = db.execute(
        catalog_service.summary_query()
        .add_columns(pairs.c.support)
        .join(pairs, pairs.c.product_id == Product.id)
        .where(Product.is_active.is_(True))
        .order_by(pairs.c.support.desc(), Product.sku)
        .limit(MAX_SUGGESTIONS)
    ).all()
    return [catalog_service.summary(p, brand, image) | {"support": n} for p, brand, image, n in rows]
