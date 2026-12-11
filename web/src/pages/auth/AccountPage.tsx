import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";

import { useAuth } from "../../auth/AuthContext";
import { Icon } from "../../components/Icon";
import { Empty, Loading } from "../../components/StatusMessage";
import { PrivacyRights } from "./PrivacyRights";
import { ProfileForm } from "./ProfileForm";
import { Breadcrumb } from "../../components/Breadcrumb";

/** Mon compte : identité, accès aux commandes ou à l'administration, profil (A-PRV-01). */
export function AccountPage() {
  const { t } = useTranslation();
  const { user, token, ready, signOut } = useAuth();
  const navigate = useNavigate();

  if (!ready)
    return (
      <div className="container page">
        <Loading />
      </div>
    );
  if (!user) {
    return (
      <div className="container page narrow">
        <h1>{t("auth.account.title")}</h1>
        <div className="section-gap">
          <Empty icon="user" message={t("auth.account.signedOut")}>
            <Link to="/connexion" className="button">
              {t("auth.login.submit")}
            </Link>
          </Empty>
        </div>
      </div>
    );
  }

  const initials =
    `${user.first_name.charAt(0)}${user.last_name?.charAt(0) ?? ""}`.toUpperCase();

  return (
    <div className="container page">
      <Breadcrumb items={[{ label: t("auth.account.title") }]} />
      <div className="page-head">
        <div>
          <h1>{t("auth.account.title")}</h1>
          <p>{t("auth.account.hello", { name: user.first_name })}</p>
        </div>
      </div>
      <div className="account">
        <aside className="panel panel--pad account-card">
          <span className="avatar" aria-hidden="true">
            {initials}
          </span>
          <div>
            <p className="text-ink">
              {user.first_name} {user.last_name}
            </p>
            <p className="small-muted">{user.email}</p>
          </div>
          <dl className="rows rows--compact">
            <div>
              <dt>{t("auth.account.role")}</dt>
              <dd>{t(`auth.roles.${user.role}`)}</dd>
            </div>
            <div>
              <dt>{t("auth.account.emailStatus")}</dt>
              <dd>
                {t(
                  user.is_email_verified
                    ? "checkout.verified"
                    : "checkout.notVerified",
                )}
              </dd>
            </div>
          </dl>
          <nav className="account-nav" aria-label={t("auth.account.navLabel")}>
            {user.role === "client" && (
              <Link to="/commandes" className="menu__item">
                <Icon name="box" />
                {t("orders.title")}
              </Link>
            )}
            {user.role === "admin" && (
              <Link to="/admin" className="menu__item">
                <Icon name="grid" />
                {t("admin.title")}
              </Link>
            )}
            <button
              type="button"
              className="menu__item"
              onClick={() => void signOut().then(() => navigate("/connexion"))}
            >
              <Icon name="logout" />
              {t("auth.account.logout")}
            </button>
          </nav>
        </aside>
        <section className="panel panel--pad">
          {user.role === "client" ? (
            <>
              <ProfileForm key={user.id} user={user} />
              {token && <PrivacyRights token={token} />}
            </>
          ) : (
            <>
              <h2>{t("auth.account.staffTitle")}</h2>
              <p className="section-text">{t("auth.account.staffBody")}</p>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
