"""Création d'un administrateur individuel avec autorisation indépendante (#215).

    python -m app.ops.admin_provisioning --courriel <a> --prenom <p> --nom <n> --issue <i>     # vérification
    python -m app.ops.admin_provisioning --courriel <a> --prenom <p> --nom <n> --issue <i> --executer

Cas visé : aucun administrateur ne peut créer le compte depuis l'application (`POST /admin/staff` exige une
session administrateur avec MFA). Ce n'est PAS un contournement : l'outil n'ouvre aucune session. Le compte
créé doit s'enrôler à la MFA avant tout accès au personnel ou à l'administration (deps.py refuse un jeton
`mfa=false` : 403 `mfa_required`).

Autorisation indépendante : la même que la récupération MFA (`app.ops.mfa_recovery.check_approval`, même
liste versionnée AUTHORIZED_APPROVERS, 24 h, ni opérateur ni auteur de l'issue, droit d'écriture, commentaire
non modifié), avec une phrase propre à ce mécanisme. La phrase contient l'EMPREINTE du courriel (SHA-256,
16 caractères), jamais l'adresse : l'approbateur vérifie l'empreinte hors bande avec le demandeur.
Usage unique commun aux deux mécanismes (`claim_approval`).

Effets, dans UNE transaction (tout ou rien) : un compte `admin` créé, MFA désactivée, courriel marqué vérifié,
mot de passe lu dans ADMIN_PROVISION_PASSWORD (politique A-AUTH-03), trace `admin_provisioned` dans
`audit_events` et dans le journal `app.security`. Un compte existant n'est JAMAIS modifié : refus.

Aucun secret ni donnée personnelle n'est affiché ni journalisé (mot de passe, jeton GitHub, courriel, nom).
"""

import argparse
import hashlib
import os
import sys
import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, ValidationError
from sqlalchemy import func, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core import security, security_log
from app.core.config import get_settings
from app.core.errors import AppError
from app.models import User, UserRole
from app.ops.mfa_recovery import (
    DEFAULT_REPOSITORY,
    TOKEN_ENV,
    Approval,
    ApprovalSource,
    GitHubApprovalSource,
    check_approval,
    claim_approval,
)
from app.schemas.auth import Email, Name
from app.services import audit_service, auth_service
from app.services.password_policy import validate_password

PASSWORD_ENV = "ADMIN_PROVISION_PASSWORD"  # noqa: S105 — nom de variable, pas un secret  # nosec B105


class ProvisioningRefused(AppError):
    """Refus de la procédure : rien n'est modifié."""


class _Identity(BaseModel):
    """Mêmes règles que la création par l'administrateur (StaffCreate)."""

    model_config = ConfigDict(extra="forbid")
    email: Email
    first_name: Name
    last_name: Name
    language: Literal["fr", "en"] = "fr"


def email_fingerprint(email: str) -> str:
    return hashlib.sha256(auth_service.normalize_email(email).encode()).hexdigest()[:16]


def approval_phrase(email: str, issue: int) -> str:
    return f"APPROUVE CREATION-ADMIN courriel-sha256={email_fingerprint(email)} issue=#{issue}"


@dataclass(frozen=True)
class Result:
    user_id: uuid.UUID
    fingerprint: str
    approval: Approval
    applied: bool


def _identity(email: str, first_name: str, last_name: str, language: str) -> _Identity:
    try:
        return _Identity(email=email, first_name=first_name, last_name=last_name, language=language)
    except ValidationError as exc:
        fields = ", ".join(sorted({str(e["loc"][0]) for e in exc.errors()}))  # jamais la valeur saisie
        raise ProvisioningRefused("invalid_identity", f"Champs invalides : {fields}.") from None


def provision(
    db: Session,
    source: ApprovalSource,
    *,
    email: str,
    first_name: str,
    last_name: str,
    issue_number: int,
    password: str,
    execute: bool,
    language: str = "fr",
    now: datetime | None = None,
) -> Result:
    """Vérifie tout, puis crée (`execute`) ou annule (vérification seule). Refus → rien n'est modifié."""
    now = now or datetime.now(UTC)
    try:
        identity = _identity(email, first_name, last_name, language)
        address = auth_service.normalize_email(identity.email)
        # Deux exécutions pour la même adresse : la seconde attend, puis voit le compte créé.
        db.execute(
            text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))"),
            {"key": f"ql-admin-provisioning:{address}"},
        )
        if db.scalar(select(User.id).where(func.lower(User.email) == address)) is not None:
            raise ProvisioningRefused(
                "email_taken", "Un compte utilise déjà ce courriel ; il n'est jamais modifié par cet outil."
            )
        approval = check_approval(
            source,
            issue_number=issue_number,
            user_id=None,
            now=now,
            phrase=approval_phrase(address, issue_number),
        )
        claim_approval(db, approval.comment_id)
        if not password:
            raise ProvisioningRefused("password_missing", f"Définir la variable {PASSWORD_ENV}.")
        validate_password(
            password, email=address, first_name=identity.first_name, last_name=identity.last_name
        )
        user = User(
            email=address,
            password_hash=security.hash_password(password),
            role=UserRole.ADMIN,
            first_name=identity.first_name,
            last_name=identity.last_name,
            language=identity.language,
            email_verified_at=now,  # l'approbation atteste l'adresse professionnelle, comme StaffCreate
            is_active=True,
        )  # mfa_enabled = False par défaut : enrôlement imposé à la première connexion
        db.add(user)
        db.flush()  # index unique uq_users_email_lower : inscription concurrente par l'API → IntegrityError
    except IntegrityError:
        db.rollback()
        security_log.security_event(security_log.ADMIN_PROVISIONING_REFUSED, None, reason="email_taken")
        raise ProvisioningRefused(
            "email_taken", "Un compte utilise déjà ce courriel ; il n'est jamais modifié par cet outil."
        ) from None
    except AppError as exc:
        db.rollback()
        security_log.security_event(security_log.ADMIN_PROVISIONING_REFUSED, None, reason=exc.code)
        raise

    fingerprint = email_fingerprint(address)
    audit_service.record(
        db,
        None,  # opérateur hors application : identifié par `requester`
        audit_service.ADMIN_PROVISIONED,
        "user",
        user.id,
        role=UserRole.ADMIN.value,
        email_sha256=fingerprint,
        issue=approval.issue,
        comment_id=approval.comment_id,
        approver=approval.approver,
        requester=approval.requester,
        approved_at=approval.approved_at,
    )
    result = Result(user.id, fingerprint, approval, applied=execute)
    if execute:
        db.commit()
        security_log.security_event(
            security_log.ADMIN_PROVISIONING_COMPLETED,
            user.id,
            issue=approval.issue,
            comment_id=approval.comment_id,
        )
    else:
        db.rollback()
    return result


def main(argv: Sequence[str] | None = None, *, source: ApprovalSource | None = None) -> int:
    parser = argparse.ArgumentParser(description="Création autorisée d'un administrateur individuel.")
    parser.add_argument("--courriel", required=True, help="Adresse du nouvel administrateur.")
    parser.add_argument("--prenom", required=True, help="Prénom.")
    parser.add_argument("--nom", required=True, help="Nom.")
    parser.add_argument("--langue", default="fr", choices=("fr", "en"), help="Langue (défaut : fr).")
    parser.add_argument(
        "--issue", required=True, type=int, help="Issue change-request portant l'approbation."
    )
    parser.add_argument("--depot", default=DEFAULT_REPOSITORY, help="Dépôt GitHub (propriétaire/nom).")
    parser.add_argument("--executer", action="store_true", help="Appliquer (sinon : vérification seule).")
    parser.add_argument("--allow-production", action="store_true", help="Autoriser APP_ENV=production.")
    args = parser.parse_args(argv)

    if get_settings().is_production and not args.allow_production:
        print(
            "Refusé : APP_ENV=production. Relancer avec --allow-production si c'est voulu.", file=sys.stderr
        )
        return 2
    if source is None:
        token = os.environ.get(TOKEN_ENV, "")
        if not token:
            print(f"Refusé : définir {TOKEN_ENV} (lecture seule du dépôt).", file=sys.stderr)
            return 2
        source = GitHubApprovalSource(args.depot, token)

    from app.db.session import SessionLocal  # connexion ouverte seulement ici

    with SessionLocal() as db:
        try:
            result = provision(
                db,
                source,
                email=args.courriel,
                first_name=args.prenom,
                last_name=args.nom,
                language=args.langue,
                issue_number=args.issue,
                password=os.environ.get(PASSWORD_ENV, ""),
                execute=args.executer,
            )
        except AppError as exc:
            print(f"Refusé ({exc.code}) : {exc.message}", file=sys.stderr)
            return 1

    a = result.approval
    print(
        f"Compte {result.user_id} (courriel-sha256={result.fingerprint}) — "
        f"issue #{a.issue}, commentaire {a.comment_id}"
    )
    print(
        f"Demandeur : {a.requester} · Approbateur indépendant : {a.approver} "
        f"({a.approved_at:%Y-%m-%d %H:%M} UTC)"
    )
    if result.applied:
        print("APPLIQUÉ : administrateur créé. Enrôlement MFA exigé à la première connexion.")
    else:
        print("VÉRIFICATION SEULE : tout est conforme, rien n'a été créé. Relancer avec --executer.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
