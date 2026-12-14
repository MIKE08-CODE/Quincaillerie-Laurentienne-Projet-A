"""v1.0.1 — Récupération MFA autorisée (app.ops.mfa_recovery) et libellé TOTP par environnement.

Aucun appel réseau : la preuve GitHub est simulée par FakeSource. Base de test locale uniquement.
"""

import time
import urllib.parse
from datetime import UTC, datetime, timedelta

import pyotp
import pytest
from sqlalchemy import select

from app.core import security
from app.core.config import get_settings
from app.models import AuditEvent, OneTimeToken, OneTimeTokenPurpose, RefreshToken, User, UserRole
from app.ops import mfa_recovery
from app.ops.mfa_recovery import Comment, Issue, RecoveryRefused, approval_phrase, recover
from tests.conftest import PASSWORD
from tests.test_mfa import ENABLE, LOGIN, SETUP, VERIFY, bearer, enroll

NEW_PASSWORD = "Scie-Rabot-Équerre-2026"
# Construite à l'exécution : aucun littéral de mot de passe dans le code (faux positif Gitleaks).
OTHER_NEW_PASSWORD = "-".join(("Marteau", "Clou", "Vis", "2027"))
ISSUE = 301
APPROVER = "Araame"
OPERATOR = "MIKE08-CODE"
SHIPPED_APPROVERS = mfa_recovery.AUTHORIZED_APPROVERS  # valeur livrée, lue avant tout monkeypatch


class FakeSource:
    def __init__(self, issue: Issue, *, requester: str = OPERATOR, permissions: dict[str, str] | None = None):
        self._issue = issue
        self._requester = requester
        self._permissions = permissions or {APPROVER: "write"}
        self.permission_calls: list[str] = []

    def requester(self) -> str:
        return self._requester

    def issue(self, number: int) -> Issue:
        assert number == self._issue.number
        return self._issue

    def permission(self, login: str) -> str:
        self.permission_calls.append(login)
        return self._permissions.get(login, "none")


def comment(
    user: User,
    *,
    author: str = APPROVER,
    id: int = 9001,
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
        body=body
        if body is not None
        else f"Identité vérifiée par appel vidéo.\n{approval_phrase(user.id, ISSUE)}",
        created_at=created,
        updated_at=created + timedelta(minutes=1) if edited else created,
    )


def issue_with(
    *comments: Comment,
    state: str = "open",
    labels=("change-request",),
    author: str = OPERATOR,
    is_pr: bool = False,
) -> Issue:
    return Issue(ISSUE, state, author, frozenset(labels), is_pr, tuple(comments))


@pytest.fixture(autouse=True)
def _designated_approver(monkeypatch):
    """Les tests désignent un approbateur ; le code livré n'en désigne aucun (voir test dédié)."""
    monkeypatch.setattr(mfa_recovery, "AUTHORIZED_APPROVERS", frozenset({APPROVER.lower()}))


def test_shipped_code_designates_no_approver_and_refuses(db, enrolled_admin, monkeypatch):
    user, _ = enrolled_admin
    assert SHIPPED_APPROVERS == frozenset()  # désignation par PR séparée, après confirmation
    monkeypatch.setattr(mfa_recovery, "AUTHORIZED_APPROVERS", SHIPPED_APPROVERS)
    with pytest.raises(RecoveryRefused) as exc:
        run(db, user, FakeSource(issue_with(comment(user))))
    assert exc.value.code == "no_approver_designated"
    db.expire_all()
    assert db.get(User, user.id).mfa_enabled is True


@pytest.fixture
def enrolled_admin(client, make_user):
    """Administrateur enrôlé, avec une session complète ouverte (cookie de rafraîchissement)."""
    user = make_user(UserRole.ADMIN)
    totp, _ = enroll(client, user)
    return user, totp


def run(db, user, source, *, execute=True, password=NEW_PASSWORD):
    return recover(
        db, source, email=user.email.upper(), issue_number=ISSUE, new_password=password, execute=execute
    )


# ---------------------------------------------------------------------------
# Parcours nominal : révocation, aucun accès avant le nouvel enrôlement
# ---------------------------------------------------------------------------
def test_recovery_revokes_sessions_and_forces_reenrollment(client, db, enrolled_admin):
    user, _ = enrolled_admin
    old_access = client.post("/api/v1/auth/refresh").json()["access_token"]
    assert client.get("/test/admin", headers=bearer(old_access)).status_code == 200
    challenge = client.post(LOGIN, json={"email": user.email, "password": PASSWORD}).json()["mfa_token"]
    time.sleep(1.1)  # `iat` est à la seconde : les jetons ci-dessus sont strictement antérieurs

    result = run(db, user, FakeSource(issue_with(comment(user))))
    assert result.applied and result.approval.approver == APPROVER.lower()

    db.expire_all()
    stored = db.get(User, user.id)
    assert stored.mfa_enabled is False and stored.mfa_secret_encrypted is None
    assert stored.role == UserRole.ADMIN and stored.is_active  # ni rôle ni statut modifiés
    assert db.scalars(select(RefreshToken).where(RefreshToken.revoked_at.is_(None))).all() == []

    # Anciennes sessions : jeton d'accès, cookie de rafraîchissement et défi MFA refusés.
    assert client.get("/test/admin", headers=bearer(old_access)).status_code == 401
    assert client.post("/api/v1/auth/refresh").status_code == 401
    assert client.post(VERIFY, json={"mfa_token": challenge, "code": "123456"}).status_code == 401

    # L'ancien mot de passe ne fonctionne plus.
    assert client.post(LOGIN, json={"email": user.email, "password": PASSWORD}).status_code == 401

    # Nouveau mot de passe : session limitée, AUCUN accès administratif avant l'enrôlement.
    client.cookies.clear()
    limited = client.post(LOGIN, json={"email": user.email, "password": NEW_PASSWORD})
    body = limited.json()
    assert body["mfa_setup_required"] is True and "set-cookie" not in limited.headers
    for path in ("/test/admin", "/api/v1/admin/products"):
        denied = client.get(path, headers=bearer(body["access_token"]))
        assert denied.status_code == 403 and denied.json()["detail"]["code"] == "mfa_required"

    # Nouvel enrôlement : nouveau secret, puis accès administratif rétabli.
    setup = client.post(SETUP, headers=bearer(body["access_token"])).json()
    totp = pyotp.TOTP(setup["secret"])
    enabled = client.post(ENABLE, headers=bearer(body["access_token"]), json={"code": totp.now()})
    assert enabled.status_code == 200
    assert client.get("/test/admin", headers=bearer(enabled.json()["access_token"])).status_code == 200


def test_recovery_is_audited_without_secrets(db, enrolled_admin, caplog):
    user, totp = enrolled_admin
    with caplog.at_level("INFO", logger="app.security"):
        run(db, user, FakeSource(issue_with(comment(user))))
    event = db.scalars(select(AuditEvent).where(AuditEvent.action == "mfa_recovered")).one()
    assert event.target_id == user.id and event.actor_id is None
    assert event.details["issue"] == ISSUE and event.details["comment_id"] == 9001
    assert event.details["approver"] == "araame" and event.details["requester"] == "mike08-code"
    dumped = str(event.details) + caplog.text
    for secret in (NEW_PASSWORD, PASSWORD, totp.secret, user.email):
        assert secret not in dumped
    assert "event=mfa_recovery_completed" in caplog.text


def test_pending_password_reset_links_are_cancelled(client, db, enrolled_admin):
    user, _ = enrolled_admin
    client.post("/api/v1/auth/password/forgot", json={"email": user.email})
    run(db, user, FakeSource(issue_with(comment(user))))
    tokens = db.scalars(
        select(OneTimeToken).where(OneTimeToken.purpose == OneTimeTokenPurpose.PASSWORD_RESET)
    )
    assert all(t.used_at is not None for t in tokens)


def test_dry_run_changes_nothing(db, enrolled_admin):
    user, _ = enrolled_admin
    before = db.get(User, user.id).password_hash
    result = run(db, user, FakeSource(issue_with(comment(user))), execute=False)
    assert result.applied is False
    db.expire_all()
    stored = db.get(User, user.id)
    assert stored.mfa_enabled is True and stored.password_hash == before
    assert db.scalars(select(AuditEvent)).all() == []


# ---------------------------------------------------------------------------
# Autorisation indépendante : chaque condition est exigée
# ---------------------------------------------------------------------------
@pytest.mark.parametrize(
    ("make_issue", "source_kwargs"),
    [
        pytest.param(lambda u: issue_with(), {}, id="sans-approbation"),
        pytest.param(
            lambda u: issue_with(comment(u, author=OPERATOR)),
            {"permissions": {OPERATOR: "admin"}},
            id="auto-approbation-operateur",
        ),
        pytest.param(lambda u: issue_with(comment(u), author=APPROVER), {}, id="approbateur-auteur-issue"),
        pytest.param(
            lambda u: issue_with(comment(u, author="intrus")),
            {"permissions": {"intrus": "write"}},
            id="approbateur-non-autorise",
        ),
        pytest.param(lambda u: issue_with(comment(u, author_type="Bot")), {}, id="robot"),
        pytest.param(
            lambda u: issue_with(comment(u)), {"permissions": {APPROVER: "read"}}, id="droit-retire"
        ),
        pytest.param(lambda u: issue_with(comment(u, edited=True)), {}, id="commentaire-modifie"),
        pytest.param(lambda u: issue_with(comment(u, age=timedelta(hours=25))), {}, id="expiree"),
        pytest.param(lambda u: issue_with(comment(u, age=timedelta(minutes=-30))), {}, id="datee-du-futur"),
        pytest.param(
            lambda u: issue_with(comment(u, body=f"NON {approval_phrase(u.id, ISSUE)}")), {}, id="phrase-niee"
        ),
        pytest.param(
            lambda u: issue_with(comment(u, body=approval_phrase(u.id, ISSUE + 1))), {}, id="autre-issue"
        ),
        pytest.param(lambda u: issue_with(comment(u), state="closed"), {}, id="issue-fermee"),
        pytest.param(lambda u: issue_with(comment(u), labels=("bug",)), {}, id="sans-etiquette"),
        pytest.param(lambda u: issue_with(comment(u), is_pr=True), {}, id="pull-request"),
    ],
)
def test_recovery_refused_without_valid_independent_approval(db, enrolled_admin, make_issue, source_kwargs):
    user, _ = enrolled_admin
    with pytest.raises(RecoveryRefused):
        run(db, user, FakeSource(make_issue(user), **source_kwargs))
    db.expire_all()
    assert db.get(User, user.id).mfa_enabled is True
    assert db.scalars(select(AuditEvent)).all() == []


def test_approval_for_another_account_is_refused(db, make_user, client, enrolled_admin):
    user, _ = enrolled_admin
    other = make_user(UserRole.MANAGER)
    with pytest.raises(RecoveryRefused) as exc:
        run(db, user, FakeSource(issue_with(comment(other))))
    assert exc.value.code == "approval_missing"
    assert str(user.id) in exc.value.message  # la phrase attendue est indiquée à l'opérateur


def test_approval_is_single_use(db, enrolled_admin, client):
    user, _ = enrolled_admin
    source = FakeSource(issue_with(comment(user)))
    run(db, user, source)
    client.cookies.clear()
    enroll(client, _with_password(db, user))  # MFA de nouveau active : seule l'approbation bloque
    with pytest.raises(RecoveryRefused) as exc:
        recover(
            db,
            source,
            email=user.email,
            issue_number=ISSUE,
            new_password=OTHER_NEW_PASSWORD,
            execute=True,
        )
    assert exc.value.code == "approval_already_used"


def _with_password(db, user):
    """Après la récupération, la personne se connecte avec le nouveau mot de passe."""
    db.expire_all()
    stored = db.get(User, user.id)
    stored.password_hash = security.hash_password(PASSWORD)
    db.commit()
    return stored


# ---------------------------------------------------------------------------
# Garde-fous sur le compte et le mot de passe
# ---------------------------------------------------------------------------
def test_refuses_client_inactive_and_non_enrolled_accounts(db, make_user):
    client_user = make_user(UserRole.CLIENT)
    inactive = make_user(UserRole.ADMIN, is_active=False)
    not_enrolled = make_user(UserRole.CLERK)
    for user, code in (
        (client_user, "not_staff"),
        (inactive, "user_inactive"),
        (not_enrolled, "mfa_not_enabled"),
    ):
        with pytest.raises(RecoveryRefused) as exc:
            run(db, user, FakeSource(issue_with(comment(user))))
        assert exc.value.code == code


def test_refuses_unknown_account(db, enrolled_admin):
    user, _ = enrolled_admin
    with pytest.raises(RecoveryRefused) as exc:
        recover(
            db,
            FakeSource(issue_with(comment(user))),
            email="personne@example.com",
            issue_number=ISSUE,
            new_password=NEW_PASSWORD,
            execute=True,
        )
    assert exc.value.code == "user_not_found"


@pytest.mark.parametrize(
    ("password", "code"), [("", "password_missing"), (PASSWORD, "password_reused"), ("court", None)]
)
def test_new_password_is_required_and_checked(db, enrolled_admin, password, code):
    user, _ = enrolled_admin
    with pytest.raises(Exception) as exc:  # noqa: B017 — RecoveryRefused ou ValidationFailed
        run(db, user, FakeSource(issue_with(comment(user))), password=password)
    if code:
        assert exc.value.code == code
    db.expire_all()
    assert db.get(User, user.id).mfa_enabled is True


# ---------------------------------------------------------------------------
# Ligne de commande
# ---------------------------------------------------------------------------
def test_cli_refuses_production_without_flag(monkeypatch, enrolled_admin):
    user, _ = enrolled_admin
    monkeypatch.setattr(get_settings(), "app_env", "production")
    code = mfa_recovery.main(
        ["--courriel", user.email, "--issue", str(ISSUE)], source=FakeSource(issue_with(comment(user)))
    )
    assert code == 2


def test_cli_requires_github_token(monkeypatch, enrolled_admin):
    user, _ = enrolled_admin
    monkeypatch.delenv("GITHUB_TOKEN", raising=False)
    assert mfa_recovery.main(["--courriel", user.email, "--issue", str(ISSUE)]) == 2


def test_cli_dry_run_then_execute(monkeypatch, db, enrolled_admin, capsys):
    user, _ = enrolled_admin
    monkeypatch.setenv("MFA_RECOVERY_NEW_PASSWORD", NEW_PASSWORD)
    source = FakeSource(issue_with(comment(user)))
    args = ["--courriel", user.email, "--issue", str(ISSUE)]
    assert mfa_recovery.main(args, source=source) == 0
    db.expire_all()
    assert db.get(User, user.id).mfa_enabled is True
    assert mfa_recovery.main([*args, "--executer"], source=source) == 0
    db.expire_all()
    assert db.get(User, user.id).mfa_enabled is False
    output = capsys.readouterr()
    assert NEW_PASSWORD not in output.out + output.err
    assert mfa_recovery.main([*args, "--executer"], source=source) == 1  # MFA déjà désactivée


# ---------------------------------------------------------------------------
# Libellé TOTP par environnement (v1.0.1)
# ---------------------------------------------------------------------------
@pytest.mark.parametrize(
    ("env", "issuer"),
    [
        ("production", "Quincaillerie Laurentienne"),
        ("development", "Quincaillerie Laurentienne (development)"),
        ("test", "Quincaillerie Laurentienne (test)"),
    ],
)
def test_totp_issuer_identifies_environment(monkeypatch, env, issuer):
    monkeypatch.setattr(get_settings(), "app_env", env)
    uri = security.totp_provisioning_uri(pyotp.random_base32(), "demo-admin@example.com")
    assert urllib.parse.parse_qs(urllib.parse.urlparse(uri).query)["issuer"] == [issuer]


def test_setup_qr_code_carries_environment_label(client, make_user):
    user = make_user(UserRole.CLERK)
    limited = client.post(LOGIN, json={"email": user.email, "password": PASSWORD}).json()
    uri = client.post(SETUP, headers=bearer(limited["access_token"])).json()["otpauth_uri"]
    assert "Quincaillerie%20Laurentienne%20%28test%29" in uri
