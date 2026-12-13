import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { authApi, takeTokenFromHash } from "../../api/auth";
import { Icon } from "../../components/Icon";
import { Loading } from "../../components/StatusMessage";
import { validateEmail } from "../../validation/rules";
import { useForm } from "../../validation/useForm";
import { AuthError } from "./AuthError";
import { TextField } from "./AuthParts";

type State = "verifying" | "verified" | "failed" | "missing";

/** Lien du courriel de vérification (A-AUTH-01) : /verifier-courriel#token=... */
export function VerifyEmailPage() {
  const { t } = useTranslation();
  const [state, setState] = useState<State>("verifying");
  const [error, setError] = useState<unknown>(null);
  const form = useForm({ email: "" }, { email: validateEmail });
  const [resent, setResent] = useState(false);
  const started = useRef(false); // un jeton est à usage unique : un seul envoi, même en StrictMode

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const token = takeTokenFromHash();
    if (!token) {
      // Le jeton est lu puis retiré de l'URL (système externe) une seule fois : cette lecture doit
      // rester dans l'effet, et l'absence de jeton n'est connue qu'ici.
      // eslint-disable-next-line react-hooks/set-state-in-effect -- état issu de l'URL, lue une seule fois
      setState("missing");
      return;
    }
    authApi
      .verifyEmail(token)
      .then(() => setState("verified"))
      .catch((err: unknown) => {
        setError(err);
        setState("failed");
      });
  }, []);

  const resend = form.handleSubmit(async ({ email }) => {
    try {
      await authApi.resendVerification(email.trim());
      setResent(true);
    } catch (err) {
      setError(err);
    }
  });

  return (
    <>
      <h1>{t("auth.verify.title")}</h1>
      {state === "verifying" && <Loading label={t("auth.verify.verifying")} />}
      {state === "verified" && (
        <div className="notice notice--ok auth-done" role="status">
          <Icon name="check" />
          <div className="notice__body">
            <p>{t("auth.verify.verified")}</p>
            <Link to="/connexion" className="button button--sm">
              {t("auth.login.submit")}
            </Link>
          </div>
        </div>
      )}
      {(state === "failed" || state === "missing") && (
        <div className="form">
          {state === "failed" ? (
            <AuthError error={error} />
          ) : (
            <div className="notice notice--error" role="alert">
              <Icon name="alert" />
              <p>{t("auth.verify.missing")}</p>
            </div>
          )}
          {resent ? (
            <div className="notice notice--ok" role="status">
              <Icon name="check" />
              <p>{t("auth.verify.resent")}</p>
            </div>
          ) : (
            <form className="form" noValidate onSubmit={resend}>
              <TextField
                label={t("auth.fields.email")}
                type="email"
                autoComplete="email"
                inputMode="email"
                spellCheck={false}
                autoCapitalize="none"
                required
                {...form.text("email")}
              />
              <button type="submit" className="button button--lg button--block">
                {t("auth.verify.resend")}
              </button>
            </form>
          )}
        </div>
      )}
    </>
  );
}
