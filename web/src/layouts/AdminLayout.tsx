import { useTranslation } from "react-i18next";
import { Link, NavLink, Outlet } from "react-router-dom";

import { useAuth } from "../auth/AuthContext";
import { Icon } from "../components/Icon";
import { LogoMark } from "../components/Logo";

/** Sections prévues par la maquette mais pas encore construites : visibles, non cliquables. */
const UPCOMING = ["catalog"] as const;

const SECTIONS = [
  ["/admin/personnel", "users"],
  ["/admin/audit", "audit"],
  ["/admin/avis", "reviews"],
  ["/admin/outils", "tools"],
] as const;

/** Gabarit de l'administration : navigation latérale (maquette « Tableau de bord admin »). */
export function AdminLayout() {
  const { t } = useTranslation();
  const { user } = useAuth();
  return (
    <div className="admin-shell">
      <aside className="admin-nav">
        <Link to="/admin" className="admin-nav__brand">
          <LogoMark tone="dark" className="admin-nav__mark" />
          <span>{t("admin.navLabel")}</span>
        </Link>
        <nav className="admin-nav__links" aria-label={t("admin.navLabel")}>
          <NavLink to="/admin" end className="admin-nav__link">
            {t("admin.nav.dashboard")}
          </NavLink>
          <NavLink to="/admin/produits" className="admin-nav__link">
            {t("admin.nav.products")}
          </NavLink>
          {SECTIONS.map(([path, key]) => (
            <NavLink key={key} to={path} className="admin-nav__link">
              {t(`admin.nav.${key}`)}
            </NavLink>
          ))}
          {UPCOMING.map((key) => (
            <span
              key={key}
              className="admin-nav__link is-upcoming"
              aria-disabled="true"
            >
              {t(`admin.nav.${key}`)}
              <span className="admin-nav__soon">{t("admin.nav.soon")}</span>
            </span>
          ))}
        </nav>
        <div className="admin-nav__foot">
          <Link to="/" className="admin-nav__back">
            <Icon name="chevronLeft" size={16} />
            {t("admin.nav.shop")}
          </Link>
          {user && (
            <p className="admin-nav__user">
              <span className="admin-nav__avatar" aria-hidden="true">
                {user.first_name.charAt(0)}
                {user.last_name.charAt(0)}
              </span>
              <span>
                <strong>
                  {user.first_name} {user.last_name}
                </strong>
                {t(`auth.roles.${user.role}`)}
              </span>
            </p>
          )}
        </div>
      </aside>
      <main id="contenu" tabIndex={-1} className="admin-main">
        <Outlet />
      </main>
    </div>
  );
}
