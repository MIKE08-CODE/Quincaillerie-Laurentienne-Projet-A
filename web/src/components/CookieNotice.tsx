import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

/** Clé de l'accusé de lecture : aucune donnée personnelle, seulement la version de l'avis lue. */
export const COOKIE_NOTICE_KEY = "ql-avis-temoins";
export const COOKIE_NOTICE_VERSION = "1";

function alreadyAcknowledged(): boolean {
  try {
    return (
      window.localStorage.getItem(COOKIE_NOTICE_KEY) === COOKIE_NOTICE_VERSION
    );
  } catch {
    return false;
  }
}

/**
 * Bandeau de témoins (A-PRV-04, Loi 25). Le site n'utilise qu'un témoin essentiel : la session
 * (`ql_refresh`, httpOnly). Aucun témoin de mesure ni de publicité : il n'y a donc rien à accepter
 * ou refuser, seulement une information à lire. Les courriels promotionnels restent sur adhésion
 * (case du profil, décochée par défaut).
 */
export function CookieNotice() {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(() => !alreadyAcknowledged());
  if (!visible) return null;

  function acknowledge() {
    try {
      window.localStorage.setItem(COOKIE_NOTICE_KEY, COOKIE_NOTICE_VERSION);
    } catch {
      // stockage indisponible (navigation privée) : le bandeau reviendra à la prochaine visite
    }
    setVisible(false);
  }

  return (
    <section
      className="cookie-notice"
      role="region"
      aria-label={t("cookies.label")}
    >
      <p className="cookie-notice__text">
        {t("cookies.text")}{" "}
        <Link to="/confidentialite">{t("cookies.more")}</Link>
      </p>
      <button type="button" className="button button--sm" onClick={acknowledge}>
        {t("cookies.ok")}
      </button>
    </section>
  );
}
