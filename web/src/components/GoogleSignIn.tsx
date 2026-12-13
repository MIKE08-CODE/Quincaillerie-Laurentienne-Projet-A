import { useState } from "react";
import { useTranslation } from "react-i18next";

import { buildUrl } from "../api/client";

/**
 * Connexion avec Google (A-AUTH-08) : navigation vers l'API, qui redirige vers Google puis revient sur le
 * site avec la session (témoin httpOnly). Le consentement à la politique est exigé pour un nouveau compte.
 */
export function GoogleSignIn({ returnPath }: { returnPath: string }) {
  const { t } = useTranslation();
  const [consent, setConsent] = useState(false);
  const href = buildUrl("/auth/google/start", {
    accept_privacy_policy: consent,
    retour: returnPath,
  });
  return (
    <div className="stack google-signin">
      <a className="button button--secondary button--block" href={href}>
        {t("auth.google.button")}
      </a>
      <label className="check small-muted">
        <input
          type="checkbox"
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
        />
        {t("auth.google.consent")}
      </label>
    </div>
  );
}

/** Message lisible pour `?google=<code>` après un retour de Google en échec. */
export function GoogleError({ code }: { code: string | null }) {
  const { t } = useTranslation();
  if (!code) return null;
  return (
    <p className="notice notice--error" role="alert">
      {t(`auth.google.errors.${code}`, {
        defaultValue: t("auth.google.errors.generic"),
      })}
    </p>
  );
}
