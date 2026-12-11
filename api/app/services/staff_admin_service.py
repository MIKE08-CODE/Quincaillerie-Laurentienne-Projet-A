"""Gestion des comptes du personnel par l'administrateur (A-ADM-02).

- Création : rôle (commis, gérant, administrateur) et magasins; le compte reçoit un lien pour définir son
  mot de passe (même mécanisme que la réinitialisation, usage unique). Aucun mot de passe ne transite.
- Modification du rôle ou des magasins : les sessions ouvertes sont fermées pour que les nouveaux droits
  s'appliquent tout de suite.
- Désactivation (jamais de suppression) : connexion impossible, sessions fermées, historique conservé.
- Un administrateur ne peut ni se désactiver ni changer son propre rôle (pas de perte d'accès accidentelle).
Chaque action est inscrite au journal d'audit (A-ADM-04).
"""

import secrets
import uuid
from datetime import UTC, datetime

from sqlalchemy import delete, func, or_, select
from sqlalchemy.orm import Session

from app.core import security
from app.core.errors import Conflict, Forbidden, NotFound, ValidationFailed
from app.models import STAFF_ROLES, StaffAssignment, Store, User, UserRole
from app.repositories import token_repository, user_repository
from app.repositories.staff_inventory_repository import page as paginate
from app.services import audit_service, auth_service


def _now() -> datetime:
    return datetime.now(UTC)


def _out(user: User) -> dict:
    return {
        "id": user.id,
        "email": user.email,
        "first_name": user.first_name,
        "last_name": user.last_name,
        "language": user.language,
        "role": user.role,
        "store_ids": sorted(user.store_ids, key=str),
        "is_active": user.is_active,
        "mfa_enabled": user.mfa_enabled,
        "last_login_at": user.last_login_at,
        "created_at": user.created_at,
    }


def _get_staff(db: Session, user_id: uuid.UUID, *, for_update: bool = False) -> User:
    user = user_repository.lock_by_id(db, user_id) if for_update else db.get(User, user_id)
    if user is None or user.role not in STAFF_ROLES:
        raise NotFound("staff_not_found", "Membre du personnel introuvable.")
    return user


def _check_stores(db: Session, role: UserRole, store_ids: list[uuid.UUID]) -> list[uuid.UUID]:
    ids = sorted(set(store_ids), key=str)
    if role in (UserRole.CLERK, UserRole.MANAGER) and not ids:
        raise ValidationFailed("store_required", "Un commis ou un gérant doit être affecté à un magasin.")
    if ids:
        found = set(db.scalars(select(Store.id).where(Store.id.in_(ids))))
        if found != set(ids):
            raise NotFound("store_not_found", "Magasin introuvable.")
    return ids


def _set_stores(db: Session, user: User, store_ids: list[uuid.UUID]) -> None:
    db.execute(delete(StaffAssignment).where(StaffAssignment.user_id == user.id))
    db.add_all([StaffAssignment(user_id=user.id, store_id=store_id) for store_id in store_ids])
    db.flush()
    db.refresh(user)


def _close_sessions(db: Session, user: User) -> None:
    now = _now()
    user.tokens_valid_after = now
    token_repository.revoke_all_refresh_tokens(db, user.id, now)


def list_staff(
    db: Session,
    *,
    role: UserRole | None,
    store_id: uuid.UUID | None,
    is_active: bool | None,
    q: str | None,
    page: int,
    size: int,
) -> dict:
    stmt = select(User).where(User.role.in_(STAFF_ROLES))
    if role:
        stmt = stmt.where(User.role == role)
    if is_active is not None:
        stmt = stmt.where(User.is_active.is_(is_active))
    if store_id:
        stmt = stmt.where(
            User.id.in_(select(StaffAssignment.user_id).where(StaffAssignment.store_id == store_id))
        )
    if q:
        escaped = q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        pattern = f"%{escaped}%"
        stmt = stmt.where(
            or_(
                User.email.ilike(pattern, escape="\\"),
                User.first_name.ilike(pattern, escape="\\"),
                User.last_name.ilike(pattern, escape="\\"),
            )
        )
    rows, total = paginate(db, stmt, (func.lower(User.last_name), User.id), page, size)
    return {"items": [_out(row[0]) for row in rows], "total": total, "page": page, "size": size}


def get_staff(db: Session, user_id: uuid.UUID) -> dict:
    return _out(_get_staff(db, user_id))


def create_staff(
    db: Session,
    admin: User,
    schedule: auth_service.Scheduler,
    *,
    email: str,
    first_name: str,
    last_name: str,
    language: str,
    role: UserRole,
    store_ids: list[uuid.UUID],
) -> dict:
    if role not in STAFF_ROLES:
        raise ValidationFailed("invalid_role", "Rôle du personnel invalide.")
    normalized = auth_service.normalize_email(email)
    if user_repository.get_by_email(db, normalized) is not None:
        raise Conflict("email_taken", "Un compte utilise déjà ce courriel.")
    ids = _check_stores(db, role, store_ids)
    user = User(
        email=normalized,
        # Empreinte d'un secret aléatoire jeté aussitôt : le compte n'a pas de mot de passe connu
        # tant que la personne n'a pas utilisé son lien d'invitation.
        password_hash=security.hash_password(secrets.token_urlsafe(32)),
        role=role,
        first_name=first_name,
        last_name=last_name,
        language=language,
        email_verified_at=_now(),  # l'administrateur atteste l'adresse professionnelle
        is_active=True,
    )
    db.add(user)
    db.flush()
    _set_stores(db, user, ids)
    audit_service.record(
        db, admin, audit_service.STAFF_CREATED, "user", user.id, role=role.value, store_ids=ids
    )
    db.commit()
    auth_service.forgot_password(db, schedule, normalized)  # lien d'invitation (usage unique)
    db.refresh(user)
    return _out(user)


def update_staff(
    db: Session,
    admin: User,
    user_id: uuid.UUID,
    *,
    role: UserRole | None,
    store_ids: list[uuid.UUID] | None,
    first_name: str | None,
    last_name: str | None,
) -> dict:
    user = _get_staff(db, user_id, for_update=True)
    new_role = role or user.role
    if role is not None and role not in STAFF_ROLES:
        raise ValidationFailed("invalid_role", "Rôle du personnel invalide.")
    if user.id == admin.id and new_role != user.role:
        raise Forbidden("cannot_change_own_role", "Vous ne pouvez pas changer votre propre rôle.")
    old_stores = sorted(user.store_ids, key=str)
    new_stores = _check_stores(db, new_role, store_ids if store_ids is not None else old_stores)
    rights_changed = False
    if new_role != user.role:
        audit_service.record(
            db,
            admin,
            audit_service.ROLE_CHANGED,
            "user",
            user.id,
            before=user.role.value,
            after=new_role.value,
        )
        user.role = new_role
        rights_changed = True
    if new_stores != old_stores:
        _set_stores(db, user, new_stores)
        audit_service.record(
            db, admin, audit_service.STORES_CHANGED, "user", user.id, before=old_stores, after=new_stores
        )
        rights_changed = True
    if first_name is not None:
        user.first_name = first_name
    if last_name is not None:
        user.last_name = last_name
    if rights_changed and user.id != admin.id:
        _close_sessions(db, user)
    db.commit()
    db.refresh(user)
    return _out(user)


def set_active(db: Session, admin: User, user_id: uuid.UUID, *, active: bool) -> dict:
    user = _get_staff(db, user_id, for_update=True)
    if user.id == admin.id:
        raise Forbidden("cannot_deactivate_self", "Vous ne pouvez pas désactiver votre propre compte.")
    if user.is_active != active:
        user.is_active = active
        if not active:
            _close_sessions(db, user)
        audit_service.record(
            db,
            admin,
            audit_service.STAFF_REACTIVATED if active else audit_service.STAFF_DEACTIVATED,
            "user",
            user.id,
        )
    db.commit()
    db.refresh(user)
    return _out(user)


def resend_invitation(db: Session, schedule: auth_service.Scheduler, user_id: uuid.UUID) -> None:
    user = _get_staff(db, user_id)
    if not user.is_active:
        raise ValidationFailed("staff_inactive", "Réactivez d'abord ce compte.")
    auth_service.forgot_password(db, schedule, user.email)
