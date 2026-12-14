"""Journal d'audit (A-ADM-04). `record` ajoute une ligne dans la transaction de l'appelant (pas de commit) :
l'action et sa trace sont validées ou annulées ensemble."""

import uuid
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session, aliased

from app.models import AuditEvent, User
from app.repositories.staff_inventory_repository import page as paginate

# Actions consignées (A-ADM-04 : prix, rôles, ajustements de stock).
PRICE_CHANGED = "price_changed"
PRODUCT_UPDATED = "product_updated"
STAFF_CREATED = "staff_created"
ROLE_CHANGED = "role_changed"
STORES_CHANGED = "stores_changed"
STAFF_DEACTIVATED = "staff_deactivated"
STAFF_REACTIVATED = "staff_reactivated"
STOCK_ADJUSTED = "stock_adjusted"
ADJUSTMENT_DECIDED = "adjustment_decided"
TRANSFER_DECIDED = "transfer_decided"
RETURN_RECORDED = "return_recorded"
MFA_RECOVERED = "mfa_recovered"  # v1.0.1 : procédure d'exploitation app.ops.mfa_recovery
ADMIN_PROVISIONED = "admin_provisioned"  # #215 : procédure d'exploitation app.ops.admin_provisioning


def _jsonable(value: object) -> object:
    if isinstance(value, uuid.UUID | datetime):
        return str(value)
    if isinstance(value, list | tuple | set):
        return [_jsonable(v) for v in value]
    if isinstance(value, dict):
        return {k: _jsonable(v) for k, v in value.items()}
    return value


def record(
    db: Session,
    actor: User | None,
    action: str,
    target_type: str,
    target_id: uuid.UUID | None,
    **details: object,
) -> None:
    db.add(
        AuditEvent(
            actor_id=actor.id if actor else None,
            action=action,
            target_type=target_type,
            target_id=target_id,
            details=_jsonable(details),
            created_at=datetime.now(UTC),
        )
    )


def list_events(
    db: Session,
    *,
    action: str | None,
    actor_id: uuid.UUID | None,
    target_type: str | None,
    target_id: uuid.UUID | None,
    since: datetime | None,
    until: datetime | None,
    page: int,
    size: int,
) -> dict:
    actor = aliased(User)
    stmt = select(AuditEvent, actor).outerjoin(actor, actor.id == AuditEvent.actor_id)
    if action:
        stmt = stmt.where(AuditEvent.action == action)
    if actor_id:
        stmt = stmt.where(AuditEvent.actor_id == actor_id)
    if target_type:
        stmt = stmt.where(AuditEvent.target_type == target_type)
    if target_id:
        stmt = stmt.where(AuditEvent.target_id == target_id)
    if since:
        stmt = stmt.where(AuditEvent.created_at >= since)
    if until:
        stmt = stmt.where(AuditEvent.created_at < until)
    rows, total = paginate(db, stmt, (AuditEvent.created_at.desc(), AuditEvent.id), page, size)
    return {
        "items": [
            {
                "id": event.id,
                "action": event.action,
                "actor_id": event.actor_id,
                "actor_name": f"{who.first_name} {who.last_name}".strip() if who else None,
                "target_type": event.target_type,
                "target_id": event.target_id,
                "details": event.details or {},
                "created_at": event.created_at,
            }
            for event, who in rows
        ],
        "total": total,
        "page": page,
        "size": size,
    }
