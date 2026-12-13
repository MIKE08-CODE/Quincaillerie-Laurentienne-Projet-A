import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { authApi, takeTokenFromHash } from "../../api/auth";
import { ApiError } from "../../api/client";
import { PasswordRules, useCommonPasswords } from "../../components/Field";
import { Icon } from "../../components/Icon";
import {
  isCommonPassword,
  validateEmail,
  validateNewPassword,
} from "../../validation/rules";
import { useForm } from "../../validation/useForm";
import { AuthError } from "./AuthError";
import { PASSWORD_CODES } from "./RegisterPage";
import { PasswordField, TextField } from "./AuthParts";

/** Demande de réinitialisation (A-AUTH-04) : même réponse que l'adresse existe ou non. */
export function ForgotPasswordPage() {
  const { t } = useTranslation();
  const form = useForm({ email: "" }, { email: validateEmail });
  const [error, setError] = useState<unknown>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = form.handleSubmit(async ({ email }) => {
    setBusy(true);
    setError(null);
    try {
      await authApi.forgotPassword(email.trim());
      setSentTo(email.trim());
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  });

  return (
    <>
      <h1>{t("auth.forgot.title")}</h1>
      <p className="auth-card__lead">{t("auth.forgot.lead")}</p>
      {sentTo ? (
        <div className="notice notice--ok auth-done" role="status">
          <Icon name="check" />
          <p>{t("auth.forgot.doneTo", { email: sentTo })}</p>
        </div>
      ) : (
        <form className="form" noValidate onSubmit={submit}>
          <TextField
            label={t("auth.fields.email")}
            type="email"
            autoComplete="email"
            inputMode="email"
            spellCheck={false}
            autoCapitalize="none"
            placeholder={t("auth.fields.emailPlaceholder")}
            required
            {...form.text("email")}
          />
          <AuthError error={error} />
          <button
            type="submit"
            className="button button--lg button--block"
            disabled={busy}
          >
            {t("auth.forgot.submit")}
          </button>
        </form>
      )}
      <p className="auth-card__alt">
        <Link to="/connexion">{t("auth.backToLogin")}</Link>
      </p>
    </>
  );
}

/** Lien du courriel de réinitialisation : /reinitialiser-mot-de-passe#token=... (30 minutes, usage unique). */
export function ResetPasswordPage() {
  const { t } = useTranslation();
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    setToken(takeTokenFromHash());
  }, []);
  const common = useCommonPasswords();
  const form = useForm(
    { password: "", confirm: "" },
    {
      password: (value) =>
        validateNewPassword(
          value,
          {},
          common !== null && isCommonPassword(value, common),
        ),
      confirm: (value, all) =>
        !value
          ? "validation.required"
          : value !== all.password
            ? "auth.reset.mismatch"
            : null,
    },
  );
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = form.handleSubmit(async ({ password }) => {
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      await authApi.resetPassword(token, password);
      form.set("password", "");
      form.set("confirm", "");
      setDone(true);
    } catch (err) {
      if (err instanceof ApiError && PASSWORD_CODES.has(err.code)) {
        form.setServerError("password", `auth.errors.${err.code}`);
      } else {
        setError(err);
      }
    } finally {
      setBusy(false);
    }
  });

  if (token === undefined) return null;

  if (!token) {
    return (
      <>
        <h1>{t("auth.reset.title")}</h1>
        <div className="notice notice--error auth-done" role="alert">
          <Icon name="alert" />
          <p>{t("auth.reset.missing")}</p>
        </div>
        <p className="auth-card__alt">
          <Link to="/mot-de-passe-oublie">{t("auth.forgot.title")}</Link>
        </p>
      </>
    );
  }

  return (
    <>
      <h1>{t("auth.reset.title")}</h1>
      {done ? (
        <div className="notice notice--ok auth-done" role="status">
          <Icon name="check" />
          <p>
            {t("auth.reset.done")}{" "}
            <Link to="/connexion">{t("auth.login.submit")}</Link>
          </p>
        </div>
      ) : (
        <form className="form" noValidate onSubmit={submit}>
          <PasswordField
            label={t("auth.fields.newPassword")}
            autoComplete="new-password"
            required
            {...form.text("password")}
          >
            <PasswordRules password={form.values.password} common={common} />
          </PasswordField>
          <PasswordField
            label={t("auth.fields.confirmPassword")}
            autoComplete="new-password"
            required
            {...form.text("confirm")}
          />
          <AuthError error={error} />
          <button
            type="submit"
            className="button button--lg button--block"
            disabled={busy}
          >
            {t("auth.reset.submit")}
          </button>
        </form>
      )}
    </>
  );
}
