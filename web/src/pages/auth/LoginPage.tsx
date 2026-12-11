import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import { GoogleError, GoogleSignIn } from "../../components/GoogleSignIn";

import { authApi, isMfaChallenge } from "../../api/auth";
import { useAuth } from "../../auth/AuthContext";
import {
  validateEmail,
  validateOtp,
  validateRequired,
} from "../../validation/rules";
import { useForm } from "../../validation/useForm";
import { AuthError } from "./AuthError";
import { AuthTabs, PasswordField, safeReturn, TextField } from "./AuthParts";

/** Connexion (A-AUTH-02), avec la deuxième étape MFA pour le personnel (A-AUTH-06). */
export function LoginPage() {
  const { t } = useTranslation();
  const { signIn, startMfaSetup } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const destination = safeReturn(params.get("retour"));
  const login = useForm(
    { email: "", password: "" },
    { email: validateEmail, password: validateRequired },
  );
  const mfa = useForm({ code: "" }, { code: validateOtp });
  const [mfaToken, setMfaToken] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<void>): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  function finish() {
    navigate(destination ?? "/compte");
  }

  const submitPassword = login.handleSubmit(({ email, password }) =>
    run(async () => {
      const result = await authApi.login(email.trim(), password);
      login.set("password", ""); // ne pas garder le mot de passe en mémoire plus que nécessaire
      if (isMfaChallenge(result)) {
        setMfaToken(result.mfa_token);
        return;
      }
      if (result.mfa_setup_required) {
        // Personnel sans MFA : le jeton limité ne donne accès qu'à la configuration de la MFA.
        startMfaSetup(result.access_token);
        navigate("/compte/mfa");
        return;
      }
      await signIn(result.access_token);
      finish();
    }),
  );

  const submitCode = mfa.handleSubmit(({ code }) =>
    mfaToken
      ? run(async () => {
          const result = await authApi.verifyMfa(mfaToken, code);
          await signIn(result.access_token);
          finish();
        })
      : undefined,
  );

  if (mfaToken) {
    return (
      <>
        <h1>{t("auth.login.mfaTitle")}</h1>
        <p className="auth-card__lead">{t("auth.login.mfaLead")}</p>
        <form className="form" noValidate onSubmit={submitCode}>
          <TextField
            label={t("auth.fields.mfaCode")}
            className="input otp"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\d{6}"
            maxLength={6}
            required
            autoFocus
            {...mfa.text("code")}
            onChange={(e) =>
              mfa.set("code", e.target.value.replace(/\D/g, "").slice(0, 6))
            }
          />
          <AuthError error={error} />
          <button
            type="submit"
            className="button button--lg button--block"
            disabled={busy}
          >
            {t("auth.login.verify")}
          </button>
        </form>
      </>
    );
  }

  return (
    <>
      <h1>{t("auth.login.title")}</h1>
      <p className="auth-card__lead">
        {destination === "/paiement"
          ? t("auth.login.leadCheckout")
          : t("auth.login.lead")}
      </p>
      <AuthTabs />
      <form className="form" noValidate onSubmit={submitPassword}>
        <TextField
          label={t("auth.fields.email")}
          type="email"
          autoComplete="email"
          inputMode="email"
          spellCheck={false}
          autoCapitalize="none"
          placeholder={t("auth.fields.emailPlaceholder")}
          required
          {...login.text("email")}
        />
        <PasswordField
          label={t("auth.fields.password")}
          aside={
            <Link to="/mot-de-passe-oublie">{t("auth.login.forgot")}</Link>
          }
          autoComplete="current-password"
          required
          {...login.text("password")}
        />
        <AuthError error={error} />
        <button
          type="submit"
          className="button button--lg button--block"
          disabled={busy}
        >
          {busy && (
            <span className="spinner spinner--light" aria-hidden="true" />
          )}
          {t("auth.login.submit")}
        </button>
      </form>
      <GoogleError code={params.get("google")} />
      <GoogleSignIn returnPath={destination ?? "/compte"} />
    </>
  );
}
