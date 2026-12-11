"""Préparation et cueillette au comptoir (A-INV-05, A-PCK-01 à 03, RA-A-06, défi A-D4; #74).

Le contrôle du MAGASIN est fait par les routes (`deps.ensure_store_access`) avant tout appel.

- Préparation (A-INV-05) : liste des commandes du magasin; `paid → preparing → ready_for_pickup` par la
  machine à états (#75). Au passage à « prête », l'empreinte du jeton QR est enregistrée (A-PCK-01).
- Validation de la cueillette (A-PCK-02, 03) : par le jeton QR, OU par le numéro de commande + le nom de
  famille. La commande doit être du magasin du comptoir (sinon 409 `wrong_store`), à l'état
  `ready_for_pickup` (sinon 409 `already_picked_up` / `order_not_ready`). Dans UNE transaction, sous verrou :
  passage à `picked_up` avec le commis et l'heure (historique), puis réservation convertie en vente
  (`inventory_service.sell_for_order`, #72). Une seconde lecture du même code échoue (RA-A-06).
"""

import uuid

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import AppError, Conflict, NotFound, ValidationFailed
from app.models import Order, OrderStatus, Store, User
from app.services import inventory_service, order_service, order_state, pickup_token

STAFF_VISIBLE = (OrderStatus.PAID, OrderStatus.PREPARING, OrderStatus.READY_FOR_PICKUP)


class InvalidPickupCode(AppError):
    status_code = 400


def _staff_view(db: Session, order: Order, customer: User | None) -> dict:
    return {
        "id": order.id,
        "number": order.number,
        "status": order.status,
        "store_id": order.store_id,
        # Minimisation (Loi 25) : le personnel voit le prénom et l'initiale du nom, pas le courriel.
        "customer": f"{customer.first_name} {customer.last_name[:1]}." if customer else "",
        "created_at": order.created_at,
        "items": order_service.order_items(db, order.id),
    }


def staff_view(db: Session, order: Order) -> dict:
    return _staff_view(db, order, db.get(User, order.user_id))


def list_store_orders(db: Session, store_id: uuid.UUID, *, status: str | None, page: int, size: int) -> dict:
    if db.get(Store, store_id) is None:
        raise NotFound("store_not_found", "Magasin introuvable.")
    statuses = [OrderStatus(status)] if status else list(STAFF_VISIBLE)
    base = (
        select(Order, User)
        .join(User, User.id == Order.user_id)
        .where(Order.store_id == store_id, Order.status.in_(statuses))
    )
    total = db.scalar(select(func.count()).select_from(base.subquery()))
    rows = db.execute(base.order_by(Order.created_at, Order.id).offset((page - 1) * size).limit(size)).all()
    return {
        "items": [_staff_view(db, o, u) for o, u in rows],
        "page": page,
        "size": size,
        "total": int(total or 0),
    }


def get_store_order(db: Session, order_id: uuid.UUID) -> Order:
    order = db.get(Order, order_id)
    if order is None:
        raise NotFound("order_not_found", "Commande introuvable.")
    return order


def advance(db: Session, staff: User, order: Order, to_status: OrderStatus) -> dict:
    """`preparing` ou `ready_for_pickup`, par la machine à états (409 si la transition est invalide)."""
    try:
        updated = order_state.transition(db, order.id, to_status, staff)
        if to_status == OrderStatus.READY_FOR_PICKUP:
            db.flush()
            when = order_service.ready_at(db, updated.id)
            token = pickup_token.sign(updated.id, updated.store_id, pickup_token.expiry_for(when))
            updated.pickup_token_hash = pickup_token.token_hash(token)
        db.commit()
    except Exception:
        db.rollback()
        raise
    return _staff_view(db, updated, db.get(User, updated.user_id))


def _find_by_number(db: Session, number: str, last_name: str) -> Order:
    order = db.scalars(select(Order).where(Order.number == number.strip().upper())).first()
    if order is None:
        raise NotFound("order_not_found", "Aucune commande ne correspond à ce numéro et à ce nom.")
    customer = db.get(User, order.user_id)
    if customer is None or customer.last_name.strip().casefold() != last_name.strip().casefold():
        # Même message que pour un numéro inconnu : on ne révèle pas l'existence de la commande.
        raise NotFound("order_not_found", "Aucune commande ne correspond à ce numéro et à ce nom.")
    return order


def validate_pickup(
    db: Session,
    staff: User,
    counter_store_id: uuid.UUID,
    *,
    token: str | None,
    order_number: str | None,
    last_name: str | None,
) -> dict:
    if token:
        try:
            claims = pickup_token.verify(token)
        except pickup_token.PickupTokenError as error:
            raise InvalidPickupCode(error.code, str(error)) from None
        order = get_store_order(db, claims.order_id)
        if order.store_id != claims.store_id or (
            order.pickup_token_hash and order.pickup_token_hash != pickup_token.token_hash(token)
        ):
            raise InvalidPickupCode("invalid_pickup_token", "Code de cueillette invalide.")
    elif order_number and last_name:
        order = _find_by_number(db, order_number, last_name)
    else:
        raise ValidationFailed(
            "pickup_identifier_required", "Fournir le code QR, ou le numéro et le nom de famille."
        )

    if order.store_id != counter_store_id:
        store = db.get(Store, order.store_id)
        raise Conflict("wrong_store", f"Cette commande doit être récupérée au magasin : {store.name}.")
    try:
        if order.status == OrderStatus.PICKED_UP:
            raise Conflict("already_picked_up", "Cette commande a déjà été récupérée.")
        try:
            # La machine à états VERROUILLE la commande : deux lectures simultanées du même code
            # s'exécutent l'une après l'autre, et la seconde trouve la commande déjà récupérée.
            order_state.transition(db, order.id, OrderStatus.PICKED_UP, staff)
        except Conflict:
            db.rollback()
            db.refresh(order)
            if order.status == OrderStatus.PICKED_UP:
                raise Conflict("already_picked_up", "Cette commande a déjà été récupérée.") from None
            raise Conflict("order_not_ready", "La commande n'est pas prête pour la cueillette.") from None
        inventory_service.sell_for_order(db, order.id, actor_id=staff.id)
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(order)
    return {
        "order_id": order.id,
        "number": order.number,
        "status": order.status,
        "picked_up_at": order_service.picked_up_at(db, order.id),
        "staff_user_id": staff.id,
        "items": order_service.order_items(db, order.id),
    }
