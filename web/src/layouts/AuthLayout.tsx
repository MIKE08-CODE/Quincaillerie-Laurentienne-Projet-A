import { useTranslation } from "react-i18next";
import { Link, Outlet } from "react-router-dom";

import { Icon } from "../components/Icon";
import { Logo } from "../components/Logo";
import { LanguageSwitch } from "./MainLayout";

/** Écran partagé des pages de compte (maquette 5) : panneau de marque à gauche, formulaire à droite. */
export function AuthLayout() {
  const { t } = useTranslation();
  const benefits = ["stock", "cart", "orders", "advisor"] as const;
  return (
    <div className="auth-shell">
      <aside className="auth-aside">
        <Logo />
        <div className="auth-aside__content">
          <h2>{t("authLayout.title")}</h2>
          <div className="glass-card auth-benefits">
            <p>{t("authLayout.intro")}</p>
            <ul>
              {benefits.map((key) => (
                <li key={key}>
                  <Icon name="check" />
                  {t(`authLayout.benefits.${key}`)}
                </li>
              ))}
            </ul>
          </div>
        </div>
        <p className="auth-aside__stores">{t("authLayout.stores")}</p>
      </aside>
      <main id="contenu" className="auth-main" tabIndex={-1}>
        <div className="auth-main__top">
          <Link to="/" className="back-link">
            <Icon name="chevronLeft" size={16} />
            {t("authLayout.back")}
          </Link>
          <LanguageSwitch variant="light" />
        </div>
        <div className="auth-main__body">
          <div className="auth-card">
            <Outlet />
          </div>
        </div>
        <footer className="auth-main__foot">
          <span>{t("footer.legal")}</span>
          <Link to="/confidentialite">{t("nav.privacy")}</Link>
        </footer>
      </main>
    </div>
  );
}
