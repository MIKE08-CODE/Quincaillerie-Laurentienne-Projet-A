import { useTranslation } from "react-i18next";
import { NavLink } from "react-router-dom";

/** Onglets « Se connecter / Créer un compte » (liens : chaque onglet a sa propre adresse). */
export function AuthTabs() {
  const { t } = useTranslation();
  return (
    <nav className="auth-card__tabs" aria-label={t("authLayout.tabs")}>
      <div className="segmented segmented--block">
        <NavLink to="/connexion" className="segmented__item">
          {t("auth.login.submit")}
        </NavLink>
        <NavLink to="/inscription" className="segmented__item">
          {t("auth.login.register")}
        </NavLink>
      </div>
    </nav>
  );
}

export { PasswordField, TextField } from "../../components/Field";

/** Adresse interne sûre pour le retour après connexion (jamais vers un autre site). */
export function safeReturn(value: string | null): string | null {
  return value && value.startsWith("/") && !value.startsWith("//")
    ? value
    : null;
}
