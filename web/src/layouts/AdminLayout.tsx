import { useTranslation } from "react-i18next";
import { NavLink, Outlet } from "react-router-dom";

import { useAuth } from "../auth/AuthContext";
import { Icon } from "../components/Icon";
import { Logo } from "../components/Logo";

/** Gabarit de l'administration (maquette 4) : navigation latérale, contenu sur fond clair. */
export function AdminLayout() {
  const { t } = useTranslation();
  const { user } = useAuth();
  return (
    <div className="admin-shell">
      <aside className="admin-nav">
        <Logo tone="dark" to="/admin" />
        <nav className="admin-nav__links" aria-label={t("admin.navLabel")}>
          <NavLink to="/admin" end className="admin-nav__link">
            <Icon name="box" />
            {t("admin.nav.products")}
          </NavLink>
          <NavLink to="/" className="admin-nav__link">
            <Icon name="store" />
            {t("admin.nav.shop")}
          </NavLink>
        </nav>
        {user && (
          <p className="admin-nav__foot">
            {user.first_name} {user.last_name} · {t(`auth.roles.${user.role}`)}
          </p>
        )}
      </aside>
      <main id="contenu" tabIndex={-1}>
        <Outlet />
      </main>
    </div>
  );
}
