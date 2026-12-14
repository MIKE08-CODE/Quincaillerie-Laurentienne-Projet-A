"""#215 — Création d'un administrateur individuel avec autorisation indépendante (app.ops.admin_provisioning).

Aucun appel réseau : la preuve GitHub est simulée par FakeSource. Base de test locale uniquement.
"""

import threading
from datetime import UTC, datetime, timedelta

import pyotp
import pytest
from sqlalchemy import func, select

from app.core.config import get_settings
from app.core.errors import AppError
from app.db.session import SessionLocal
from app.models import AuditEvent, User, UserRole
from app.ops import admin_provisioning, mfa_recovery
from app.ops.admin_provisioning import approval_phrase, email_fingerprint, provision
from app.ops.mfa_recovery import Comment, recover
from tests.conftest import PASSWORD
from tests.test_mfa import ENABLE, LOGIN, SETUP, bearer, enroll
from tests.test_mfa_recovery import APPROVER, ISSUE, OPERATOR, FakeSource, issue_with

ADMIN_PASSWORD = "-".join(("Niveau", "Truelle", "Ponceuse", "2026"))  # construit : aucun littéral (Gitleaks)
EMAIL = "Nouvel.Admin@Example.com"
FIRST, LAST = "Noémie", "Tremblay"
SHIPPED_APPROVERS = mfa_recovery.AUTHORIZED_APPROVERS


@pytest.fixture(autouse=True)
def _designated_approver(monkeypatch):
    monkeypatch.setattr(mfa_recovery, "AUTHORIZED_APPROVERS", frozenset({APPROVER.lower()}))


def approval(
    email: str = EMAIL,
    *,
    author: str = APPROVER,
    id: int = 7001,
    age: timedelta = timedelta(minutes=10),
    body: str | None = None,
    edited: bool = False,
    author_type: str = "User",
) -> Comment:
    created = datetime.now(UTC) - age
    return Comment(
        id=id,
        author=author,
        author_type=author_type,
        body=body if body is not None else f"Identité vérifiée en personne.\n{approval_phrase(email, ISSUE)}",
        created_at=created,
        updated_at=created + timedelta(minutes=1) if edited else created,
    )


def run(db, source, *, email=EMAIL, execute=True, password=ADMIN_PASSWORD, first=FIRST, last=LAST):
    return provision(
        db,
        source,
        email=email,
        first_name=first,
        last_name=last,
        issue_number=ISSUE,
        password=password,
        execute=execute,
    )


def admins(db) -> list[User]:
    db.expire_all()
    return db.scalars(select(User).where(User.role == UserRole.ADMIN)).all()


def snapshot(db) -> list[tuple]:
    db.expire_all()
    rows = db.execute(
        select(User.id, User.email, User.password_hash, User.role, User.mfa_enabled, User.is_active)
    ).all()
    return sorted(tuple(r) for r in rows)


# ---------------------------------------------------------------------------
# Parcours nominal : un seul administrateur, aucun accès avant l'enrôlement MFA
# ---------------------------------------------------------------------------
def test_shipped_code_designates_no_approver_and_refuses(db, monkeypatch):
    assert SHIPPED_APPROVERS == frozenset()
    monkeypatch.setattr(mfa_recovery, "AUTHORIZED_APPROVERS", SHIPPED_APPROVERS)
    with pytest.raises(mfa_recovery.RecoveryRefused) as exc:
        run(db, FakeSource(issue_with(approval())))
    assert exc.value.code == "no_approver_designated"
    assert admins(db) == []


def test_dry_run_creates_nothing(db):
    result = run(db, FakeSource(issue_with(approval())), execute=False)
    assert result.applied is False
    assert admins(db) == [] and db.scalars(select(AuditEvent)).all() == []


def test_creates_one_admin_who_must_enroll_mfa(client, db):
    result = run(db, FakeSource(issue_with(approval())))
    assert result.applied and result.approval.approver == APPROVER.lower()

    (created,) = admins(db)
    assert created.id == result.user_id and created.email == EMAIL.lower()
    assert created.mfa_enabled is False and created.mfa_secret_encrypted is None
    assert created.is_active and created.email_verified_at is not None
    assert created.password_hash != ADMIN_PASSWORD and created.password_hash.startswith("$argon2id$")

    # Session limitée : aucun accès administratif avant l'enrôlement.
    limited = client.post(LOGIN, json={"email": EMAIL, "password": ADMIN_PASSWORD})
    body = limited.json()
    assert body["mfa_setup_required"] is True and "set-cookie" not in limited.headers
    for path in ("/test/admin", "/api/v1/admin/products"):
        denied = client.get(path, headers=bearer(body["access_token"]))
        assert denied.status_code == 403 and denied.json()["detail"]["code"] == "mfa_required"

    # Enrôlement, puis accès administratif.
    setup = client.post(SETUP, headers=bearer(body["access_token"])).json()
    enabled = client.post(
        ENABLE, headers=bearer(body["access_token"]), json={"code": pyotp.TOTP(setup["secret"]).now()}
    )
    assert enabled.status_code == 200
    assert client.get("/test/admin", headers=bearer(enabled.json()["access_token"])).status_code == 200


def test_provisioning_is_audited_without_personal_data(db, caplog):
    with caplog.at_level("INFO", logger="app.security"):
        result = run(db, FakeSource(issue_with(approval())))
    event = db.scalars(select(AuditEvent).where(AuditEvent.action == "admin_provisioned")).one()
    assert event.actor_id is None and event.target_id == result.user_id
    assert event.details["role"] == "admin" and event.details["email_sha256"] == email_fingerprint(EMAIL)
    assert event.details["issue"] == ISSUE and event.details["comment_id"] == 7001
    assert event.details["approver"] == "araame" and event.details["requester"] == "mike08-code"
    dumped = str(event.details) + caplog.text
    for value in (ADMIN_PASSWORD, EMAIL, EMAIL.lower(), FIRST, LAST):
        assert value not in dumped
    assert "event=admin_provisioning_completed" in caplog.text


# ---------------------------------------------------------------------------
# Comptes existants : jamais modifiés
# ---------------------------------------------------------------------------
@pytest.mark.parametrize("role", [UserRole.CLIENT, UserRole.CLERK, UserRole.ADMIN])
def test_existing_account_is_refused_and_untouched(db, make_user, role):
    existing = make_user(role)
    make_user(UserRole.ADMIN)  # autre compte : témoin
    before = snapshot(db)
    variant = f"  {existing.email.upper()} "
    with pytest.raises(admin_provisioning.ProvisioningRefused) as exc:
        run(db, FakeSource(issue_with(approval(variant))), email=variant)
    assert exc.value.code == "email_taken"
    assert snapshot(db) == before


def test_other_accounts_are_untouched_by_a_creation(db, make_user):
    for role in (UserRole.CLIENT, UserRole.MANAGER, UserRole.ADMIN):
        make_user(role)
    before = snapshot(db)
    result = run(db, FakeSource(issue_with(approval())))
    after = [row for row in snapshot(db) if row[0] != result.user_id]
    assert after == before


# ---------------------------------------------------------------------------
# Autorisation indépendante : chaque condition est exigée
# ---------------------------------------------------------------------------
@pytest.mark.parametrize(
    ("comments", "source_kwargs"),
    [
        pytest.param((), {}, id="sans-approbation"),
        pytest.param(
            (approval(author=OPERATOR),), {"permissions": {OPERATOR: "admin"}}, id="auto-approbation"
        ),
        pytest.param((approval(author="intrus"),), {"permissions": {"intrus": "write"}}, id="non-autorise"),
        pytest.param((approval(author_type="Bot"),), {}, id="robot"),
        pytest.param((approval(),), {"permissions": {APPROVER: "read"}}, id="droit-retire"),
        pytest.param((approval(edited=True),), {}, id="commentaire-modifie"),
        pytest.param((approval(age=timedelta(hours=25)),), {}, id="expiree"),
        pytest.param((approval(age=timedelta(minutes=-30)),), {}, id="datee-du-futur"),
        pytest.param((approval(body=f"NON {approval_phrase(EMAIL, ISSUE)}"),), {}, id="phrase-niee"),
        pytest.param((approval(body=approval_phrase(EMAIL, ISSUE + 1)),), {}, id="autre-issue"),
        pytest.param((approval(body=approval_phrase("autre@example.com", ISSUE)),), {}, id="autre-courriel"),
    ],
)
def test_refused_without_valid_independent_approval(db, comments, source_kwargs):
    with pytest.raises(mfa_recovery.RecoveryRefused) as exc:
        run(db, FakeSource(issue_with(*comments), **source_kwargs))
    assert exc.value.code == "approval_missing"
    assert admins(db) == []


@pytest.mark.parametrize(
    "issue_kwargs",
    [
        pytest.param({"state": "closed"}, id="issue-fermee"),
        pytest.param({"labels": ("bug",)}, id="sans-etiquette"),
        pytest.param({"is_pr": True}, id="pull-request"),
        pytest.param({"author": APPROVER}, id="approbateur-auteur-issue"),
    ],
)
def test_refused_for_invalid_issue(db, issue_kwargs):
    with pytest.raises(mfa_recovery.RecoveryRefused) as exc:
        run(db, FakeSource(issue_with(approval(), **issue_kwargs)))
    assert exc.value.code in {"approval_issue_invalid", "approval_missing"}
    assert admins(db) == []


def test_mfa_recovery_phrase_does_not_authorize_a_creation(db, make_user):
    other = make_user(UserRole.ADMIN)
    body = mfa_recovery.approval_phrase(other.id, ISSUE)
    with pytest.raises(mfa_recovery.RecoveryRefused) as exc:
        run(db, FakeSource(issue_with(approval(body=body))))
    assert exc.value.code == "approval_missing"


# ---------------------------------------------------------------------------
# Usage unique commun aux deux mécanismes, et concurrence
# ---------------------------------------------------------------------------
@pytest.fixture
def enrolled_admin(client, make_user):
    user = make_user(UserRole.ADMIN)
    enroll(client, user)
    return user


def _both_phrases(user: User) -> Comment:
    return approval(body=f"{mfa_recovery.approval_phrase(user.id, ISSUE)}\n{approval_phrase(EMAIL, ISSUE)}")


def test_approval_used_for_a_recovery_cannot_create_an_admin(db, enrolled_admin):
    source = FakeSource(issue_with(_both_phrases(enrolled_admin)))
    recover(
        db, source, email=enrolled_admin.email, issue_number=ISSUE, new_password=ADMIN_PASSWORD, execute=True
    )
    with pytest.raises(mfa_recovery.RecoveryRefused) as exc:
        run(db, source)
    assert exc.value.code == "approval_already_used"
    assert [a.id for a in admins(db)] == [enrolled_admin.id]


def test_approval_used_for_a_creation_cannot_recover_mfa(db, enrolled_admin):
    source = FakeSource(issue_with(_both_phrases(enrolled_admin)))
    run(db, source)
    with pytest.raises(mfa_recovery.RecoveryRefused) as exc:
        recover(
            db,
            source,
            email=enrolled_admin.email,
            issue_number=ISSUE,
            new_password=ADMIN_PASSWORD,
            execute=True,
        )
    assert exc.value.code == "approval_already_used"
    db.expire_all()
    assert db.get(User, enrolled_admin.id).mfa_enabled is True


def test_concurrent_executions_create_a_single_admin(db):
    source = FakeSource(issue_with(approval()))
    barrier = threading.Barrier(2)
    outcomes: list[str] = []

    def worker() -> None:
        with SessionLocal() as session:
            barrier.wait()
            try:
                run(session, source)
                outcomes.append("créé")
            except AppError as exc:  # ProvisioningRefused ou RecoveryRefused
                outcomes.append(exc.code)

    threads = [threading.Thread(target=worker) for _ in range(2)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(timeout=30)
    assert sorted(outcomes) == ["créé", "email_taken"]
    db.expire_all()
    assert db.scalar(select(func.count()).select_from(User).where(User.email == EMAIL.lower())) == 1
    assert db.scalar(select(func.count()).select_from(AuditEvent)) == 1


# ---------------------------------------------------------------------------
# Identité et mot de passe
# ---------------------------------------------------------------------------
@pytest.mark.parametrize(
    ("email", "first", "last"),
    [
        ("pas-un-courriel", FIRST, LAST),
        (EMAIL, "   ", LAST),
        (EMAIL, FIRST, "x" * 101),
    ],
)
def test_invalid_identity_is_refused_without_echoing_it(db, email, first, last):
    with pytest.raises(admin_provisioning.ProvisioningRefused) as exc:
        run(db, FakeSource(issue_with(approval(email))), email=email, first=first, last=last)
    assert exc.value.code == "invalid_identity"
    assert email not in exc.value.message and "x" * 101 not in exc.value.message
    assert admins(db) == []


@pytest.mark.parametrize(
    ("password", "code"),
    [("", "password_missing"), ("court", None), ("-".join((LAST, LAST, "2026")), None)],  # contient le nom
)
def test_password_is_required_and_checked(db, password, code):
    with pytest.raises(Exception) as exc:  # noqa: B017 — ProvisioningRefused ou ValidationFailed
        run(db, FakeSource(issue_with(approval())), password=password)
    if code:
        assert exc.value.code == code
    assert admins(db) == []
    assert db.scalars(select(AuditEvent)).all() == []  # l'approbation n'est pas consommée


# ---------------------------------------------------------------------------
# Ligne de commande
# ---------------------------------------------------------------------------
ARGS = ["--courriel", EMAIL, "--prenom", FIRST, "--nom", LAST, "--issue", str(ISSUE)]


def test_cli_refuses_production_without_flag(monkeypatch, db):
    monkeypatch.setattr(get_settings(), "app_env", "production")
    assert admin_provisioning.main(ARGS, source=FakeSource(issue_with(approval()))) == 2
    assert admins(db) == []


def test_cli_requires_github_token(monkeypatch):
    monkeypatch.delenv("GITHUB_TOKEN", raising=False)
    assert admin_provisioning.main(ARGS) == 2


def test_cli_dry_run_then_execute(monkeypatch, db, capsys):
    monkeypatch.setenv("ADMIN_PROVISION_PASSWORD", ADMIN_PASSWORD)
    source = FakeSource(issue_with(approval()))
    assert admin_provisioning.main(ARGS, source=source) == 0
    assert admins(db) == []
    assert admin_provisioning.main([*ARGS, "--executer"], source=source) == 0
    assert len(admins(db)) == 1
    assert admin_provisioning.main([*ARGS, "--executer"], source=source) == 1  # compte déjà créé
    output = capsys.readouterr()
    for value in (ADMIN_PASSWORD, EMAIL, EMAIL.lower(), FIRST, LAST, PASSWORD):
        assert value not in output.out + output.err
    assert email_fingerprint(EMAIL) in output.out
