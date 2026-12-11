import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router-dom";

import type { CurrentUser } from "../../api/auth";
import { useAuth } from "../../auth/AuthContext";
import { Icon } from "../../components/Icon";
import { Empty, Loading } from "../../components/StatusMessage";

/**
 * Accès réservé à l'administrateur (session complète, MFA comprise) : affiche la connexion,
 * le refus ou le contenu. Le contenu reçoit le jeton et l'utilisateur déjà vérifiés.
 */
export function AdminGate({
  children,
}: {
  children: (session: { token: string; user: CurrentUser }) => ReactNode;
}) {
  const { t } = useTranslation();
  const { token, user, ready } = useAuth();
  const { pathname } = useLocation();

  if (!ready)
    return (
      <div className="admin-gate">
        <Loading />
      </div>
    );
  if (!user || !token)
    return (
      <div className="admin-gate">
        <Empty icon="lock" message={t("admin.signIn")}>
          <Link
            to={`/connexion?retour=${encodeURIComponent(pathname)}`}
            className="button"
          >
            {t("auth.login.submit")}
          </Link>
        </Empty>
      </div>
    );
  if (user.role !== "admin")
    return (
      <div className="admin-gate">
        <div className="notice notice--error" role="alert">
          <Icon name="lock" />
          <p>{t("admin.errors.insufficient_role")}</p>
        </div>
      </div>
    );
  return <>{children({ token, user })}</>;
}
