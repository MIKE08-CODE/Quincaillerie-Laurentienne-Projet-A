"""Récupération de la MFA d'un membre du personnel (correctif v1.0.1, A-AUTH-06).

    python -m app.ops.mfa_recovery --courriel <adresse> --issue <numéro>              # vérification seule
    python -m app.ops.mfa_recovery --courriel <adresse> --issue <numéro> --executer   # application

Cas visé : le membre du personnel a perdu son application TOTP et aucun autre administrateur ne peut
l'aider. Ce n'est PAS un contournement : la procédure n'ouvre aucune session et ne donne aucun accès.
Elle remet le compte dans l'état « première connexion » ; la personne doit se reconnecter avec un
NOUVEAU mot de passe puis s'enrôler de nouveau (/mfa/setup → /mfa/enable) avant tout accès au
personnel ou à l'administration (deps.py refuse un jeton `mfa=false` : 403 `mfa_required`).

Autorisation indépendante (séparation des tâches), vérifiée en direct auprès de GitHub :
- une issue OUVERTE du dépôt, étiquetée `change-request`, décrit la demande ;
- un commentaire d'approbation contient la phrase exacte `approval_phrase()` (UUID du compte + issue) ;
- son auteur figure dans AUTHORIZED_APPROVERS (liste versionnée : la modifier exige une PR sur `main`),
  a encore un droit d'écriture sur le dépôt, n'est ni l'opérateur (titulaire du GITHUB_TOKEN) ni
  l'auteur de l'issue, et n'a pas modifié son commentaire ;
- l'approbation date de moins de 24 h et ne sert qu'une fois (son identifiant est consigné dans
  `audit_events` ; une seconde utilisation est refusée).

Effets, dans UNE transaction (tout ou rien) : secret MFA effacé (sans être lu : la clé de chiffrement
n'est pas utilisée), MFA désactivée, mot de passe remplacé (variable MFA_RECOVERY_NEW_PASSWORD, politique
A-AUTH-03), sessions révoquées et jetons d'accès invalidés, liens de réinitialisation en attente annulés,
verrouillage remis à zéro, trace dans `audit_events` et dans le journal `app.security`.
Rôle, magasins, statut actif et courriel vérifié ne changent pas.

Aucun secret n'est affiché ni journalisé (mot de passe, jeton GitHub, secret TOTP).
"""

import argparse
import json
import os
import re
import sys
import urllib.error
import urllib.request
import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Protocol

from sqlalchemy import func, select, text, update
from sqlalchemy.orm import Session

from app.core import security, security_log
from app.core.config import get_settings
from app.core.errors import AppError
from app.models import AuditEvent, OneTimeToken, OneTimeTokenPurpose, User
from app.repositories import token_repository, user_repository
from app.services import audit_service, auth_service
from app.services.password_policy import validate_password

DEFAULT_REPOSITORY = "MIKE08-CODE/Quincaillerie-Laurentienne-Projet-A"
REQUIRED_LABEL = "change-request"
APPROVAL_TTL = timedelta(hours=24)
CLOCK_SKEW = timedelta(minutes=5)
WRITE_PERMISSIONS = frozenset({"admin", "maintain", "write"})
PASSWORD_ENV = "MFA_RECOVERY_NEW_PASSWORD"  # noqa: S105 — nom de variable, pas un secret  # nosec B105
TOKEN_ENV = "GITHUB_TOKEN"  # noqa: S105 — nom de variable, pas un secret  # nosec B105

# Approbateurs indépendants (identifiants GitHub, en minuscules). Versionnée : toute désignation passe par
# une PR relue sur `main`, APRÈS confirmation écrite de l'indépendance et de l'habilitation de la personne.
# Le responsable (opérateur) n'y figure jamais. Liste vide = procédure refusée (aucun approbateur désigné).
AUTHORIZED_APPROVERS: frozenset[str] = frozenset()


class RecoveryRefused(AppError):
    """Refus de la procédure : rien n'est modifié."""


# ---------------------------------------------------------------------------
# Preuve d'autorisation
# ---------------------------------------------------------------------------
@dataclass(frozen=True)
class Comment:
    id: int
    author: str
    author_type: str  # « User » ou « Bot »
    body: str
    created_at: datetime
    updated_at: datetime


@dataclass(frozen=True)
class Issue:
    number: int
    state: str
    author: str
    labels: frozenset[str]
    is_pull_request: bool
    comments: tuple[Comment, ...]


class ApprovalSource(Protocol):
    def requester(self) -> str:
        """Identifiant GitHub de l'opérateur (titulaire du jeton)."""

    def issue(self, number: int) -> Issue: ...

    def permission(self, login: str) -> str:
        """Droit actuel de `login` sur le dépôt : admin, maintain, write, triage, read ou none."""


@dataclass(frozen=True)
class Approval:
    issue: int
    comment_id: int
    approver: str
    requester: str
    approved_at: datetime


def approval_phrase(user_id: uuid.UUID, issue: int) -> str:
    return f"APPROUVE RECUPERATION-MFA utilisateur={user_id} issue=#{issue}"


def _contains_phrase(body: str, phrase: str) -> bool:
    """La phrase doit occuper une ligne entière : « NON APPROUVE … » ou une citation ne comptent pas."""
    return any(line.strip() == phrase for line in body.splitlines())


def check_approval(
    source: ApprovalSource,
    *,
    issue_number: int,
    user_id: uuid.UUID | None,
    now: datetime,
    phrase: str | None = None,
) -> Approval:
    """`phrase` : phrase propre à un autre mécanisme (#215) ; par défaut, celle de la récupération MFA."""
    if phrase is None:
        if user_id is None:
            raise ValueError("user_id ou phrase requis")
        phrase = approval_phrase(user_id, issue_number)
    if not AUTHORIZED_APPROVERS:
        raise RecoveryRefused(
            "no_approver_designated",
            "Aucun approbateur indépendant n'est désigné (AUTHORIZED_APPROVERS) : procédure impossible.",
        )
    requester = source.requester().lower()
    issue = source.issue(issue_number)
    if issue.is_pull_request or issue.state != "open":
        raise RecoveryRefused(
            "approval_issue_invalid", f"L'issue #{issue_number} doit être une issue ouverte."
        )
    if REQUIRED_LABEL not in issue.labels:
        raise RecoveryRefused(
            "approval_issue_invalid", f"L'issue #{issue_number} doit porter l'étiquette « {REQUIRED_LABEL} »."
        )

    reasons: list[str] = []
    for comment in sorted(issue.comments, key=lambda c: c.created_at, reverse=True):
        if not _contains_phrase(comment.body, phrase):
            continue
        approver = comment.author.lower()
        if approver in {requester, issue.author.lower()}:
            reasons.append(f"commentaire {comment.id} : auto-approbation refusée")
        elif comment.author_type != "User":
            reasons.append(f"commentaire {comment.id} : un robot ne peut pas approuver")
        elif approver not in AUTHORIZED_APPROVERS:
            reasons.append(f"commentaire {comment.id} : {comment.author} n'est pas un approbateur autorisé")
        elif comment.updated_at != comment.created_at:
            reasons.append(f"commentaire {comment.id} : modifié après publication")
        elif comment.created_at > now + CLOCK_SKEW or now - comment.created_at > APPROVAL_TTL:
            reasons.append(f"commentaire {comment.id} : approbation expirée (24 h)")
        elif source.permission(comment.author) not in WRITE_PERMISSIONS:
            reasons.append(f"commentaire {comment.id} : {comment.author} n'a plus de droit d'écriture")
        else:
            return Approval(issue_number, comment.id, approver, requester, comment.created_at)

    detail = "; ".join(reasons) if reasons else "aucun commentaire ne contient la phrase attendue"
    raise RecoveryRefused(
        "approval_missing",
        f"Approbation indépendante introuvable ({detail}). Un approbateur autorisé doit publier, "
        f"sur une ligne seule, dans l'issue #{issue_number} : {phrase}",
    )


class GitHubApprovalSource:
    """Lecture seule de l'API REST GitHub (bibliothèque standard, HTTPS uniquement)."""

    API = "https://api.github.com"

    def __init__(self, repository: str, token: str) -> None:
        if not re.fullmatch(r"[\w.-]+/[\w.-]+", repository):
            raise RecoveryRefused("invalid_repository", "Dépôt GitHub invalide (format propriétaire/nom).")
        self._repo = repository
        self._token = token

    def _get(self, path: str) -> object:
        request = urllib.request.Request(  # noqa: S310 — URL construite sur la constante HTTPS API
            f"{self.API}{path}",
            headers={
                "Accept": "application/vnd.github+json",
                "Authorization": f"Bearer {self._token}",
                "X-GitHub-Api-Version": "2022-11-28",
                "User-Agent": "ql-mfa-recovery",
            },
        )
        try:
            with urllib.request.urlopen(request, timeout=20) as response:  # noqa: S310  # nosec B310
                return json.load(response)
        except urllib.error.HTTPError as exc:
            raise RecoveryRefused(
                "github_unavailable", f"GitHub a répondu {exc.code} pour {path.split('?')[0]}."
            ) from None
        except urllib.error.URLError:
            raise RecoveryRefused("github_unavailable", "GitHub est injoignable.") from None

    def requester(self) -> str:
        return str(self._get("/user")["login"])  # type: ignore[index]

    def issue(self, number: int) -> Issue:
        data = self._get(f"/repos/{self._repo}/issues/{number}")
        comments: list[Comment] = []
        for page in range(1, 21):  # 2 000 commentaires au plus
            batch = self._get(f"/repos/{self._repo}/issues/{number}/comments?per_page=100&page={page}")
            for c in batch:  # type: ignore[union-attr]
                comments.append(
                    Comment(
                        id=int(c["id"]),
                        author=c["user"]["login"],
                        author_type=c["user"]["type"],
                        body=c.get("body") or "",
                        created_at=_parse_time(c["created_at"]),
                        updated_at=_parse_time(c["updated_at"]),
                    )
                )
            if len(batch) < 100:  # type: ignore[arg-type]
                break
        return Issue(
            number=number,
            state=data["state"],  # type: ignore[index]
            author=data["user"]["login"],  # type: ignore[index]
            labels=frozenset(label["name"] for label in data["labels"]),  # type: ignore[index]
            is_pull_request="pull_request" in data,  # type: ignore[operator]
            comments=tuple(comments),
        )

    def permission(self, login: str) -> str:
        data = self._get(f"/repos/{self._repo}/collaborators/{login}/permission")
        return str(data["permission"])  # type: ignore[index]


def _parse_time(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(UTC)


# ---------------------------------------------------------------------------
# Récupération
# ---------------------------------------------------------------------------
@dataclass(frozen=True)
class Result:
    user_id: uuid.UUID
    approval: Approval
    applied: bool


# Actions qui consomment une approbation GitHub : une approbation ne sert qu'une fois, tous mécanismes
# confondus (récupération MFA, provisionnement d'un administrateur #215).
APPROVAL_ACTIONS = (audit_service.MFA_RECOVERED, audit_service.ADMIN_PROVISIONED)


def claim_approval(db: Session, comment_id: int) -> None:
    """Refuse une approbation déjà consommée. Le verrou transactionnel sérialise deux exécutions
    simultanées sur la même approbation : la seconde attend la fin de la première, puis voit sa trace."""
    db.execute(
        text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))"),
        {"key": f"ql-approval:{comment_id}"},
    )
    used = db.scalar(
        select(AuditEvent.id).where(
            AuditEvent.action.in_(APPROVAL_ACTIONS),
            AuditEvent.details["comment_id"].as_integer() == comment_id,
        )
    )
    if used is not None:
        raise RecoveryRefused(
            "approval_already_used", "Cette approbation a déjà servi : en demander une autre."
        )


def recover(
    db: Session,
    source: ApprovalSource,
    *,
    email: str,
    issue_number: int,
    new_password: str,
    execute: bool,
    now: datetime | None = None,
) -> Result:
    """Vérifie tout, puis applique (`execute`) ou annule (vérification seule). Refus → rien n'est modifié."""
    now = now or datetime.now(UTC)
    found: uuid.UUID | None = None
    try:
        found = db.scalar(
            select(User.id).where(func.lower(User.email) == auth_service.normalize_email(email))
        )
        user = user_repository.lock_by_id(db, found) if found else None  # sérialise deux exécutions
        if user is None:
            raise RecoveryRefused("user_not_found", "Aucun compte ne correspond à cette adresse.")
        if not user.is_staff:
            raise RecoveryRefused("not_staff", "La MFA ne concerne que le personnel.")
        if not user.is_active or user.anonymized_at is not None:
            raise RecoveryRefused("user_inactive", "Le compte est désactivé.")
        if not user.mfa_enabled:
            raise RecoveryRefused(
                "mfa_not_enabled", "La MFA n'est pas activée : la personne peut s'enrôler normalement."
            )

        approval = check_approval(source, issue_number=issue_number, user_id=user.id, now=now)
        claim_approval(db, approval.comment_id)

        if not new_password:
            raise RecoveryRefused("password_missing", f"Définir la variable {PASSWORD_ENV}.")
        validate_password(
            new_password, email=user.email, first_name=user.first_name, last_name=user.last_name
        )
        if security.verify_password(new_password, user.password_hash):
            raise RecoveryRefused("password_reused", "Le nouveau mot de passe doit différer de l'ancien.")
    except AppError as exc:
        db.rollback()
        security_log.security_event(security_log.MFA_RECOVERY_REFUSED, found, reason=exc.code)
        raise

    # Retour à l'état « première connexion » : aucun accès au personnel avant un nouvel enrôlement.
    user.mfa_enabled = False
    user.mfa_secret_encrypted = None
    user.mfa_last_used_step = None
    user.password_hash = security.hash_password(new_password)
    auth_service.reset_failed_attempts(user)
    token_repository.revoke_all_refresh_tokens(db, user.id, now)
    user.tokens_valid_after = now  # jetons d'accès et défis MFA déjà émis refusés
    db.execute(
        update(OneTimeToken)
        .where(
            OneTimeToken.user_id == user.id,
            OneTimeToken.purpose == OneTimeTokenPurpose.PASSWORD_RESET,
            OneTimeToken.used_at.is_(None),
        )
        .values(used_at=now)
    )
    audit_service.record(
        db,
        None,  # opérateur hors application : identifié par `requester`
        audit_service.MFA_RECOVERED,
        "user",
        user.id,
        issue=approval.issue,
        comment_id=approval.comment_id,
        approver=approval.approver,
        requester=approval.requester,
        approved_at=approval.approved_at,
    )
    result = Result(user.id, approval, applied=execute)
    if execute:
        db.commit()
        security_log.security_event(
            security_log.MFA_RECOVERY_COMPLETED, user.id, issue=approval.issue, comment_id=approval.comment_id
        )
    else:
        db.rollback()
    return result


def main(argv: Sequence[str] | None = None, *, source: ApprovalSource | None = None) -> int:
    parser = argparse.ArgumentParser(description="Récupération autorisée de la MFA d'un membre du personnel.")
    parser.add_argument("--courriel", required=True, help="Adresse du compte du personnel.")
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
            result = recover(
                db,
                source,
                email=args.courriel,
                issue_number=args.issue,
                new_password=os.environ.get(PASSWORD_ENV, ""),
                execute=args.executer,
            )
        except AppError as exc:
            print(f"Refusé ({exc.code}) : {exc.message}", file=sys.stderr)
            return 1

    a = result.approval
    print(f"Compte {result.user_id} — issue #{a.issue}, commentaire {a.comment_id}")
    print(
        f"Demandeur : {a.requester} · Approbateur indépendant : {a.approver} "
        f"({a.approved_at:%Y-%m-%d %H:%M} UTC)"
    )
    if result.applied:
        print(
            "APPLIQUÉ : MFA réinitialisée, sessions révoquées. "
            "Nouvel enrôlement exigé à la prochaine connexion."
        )
    else:
        print("VÉRIFICATION SEULE : tout est conforme, rien n'a été modifié. Relancer avec --executer.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
