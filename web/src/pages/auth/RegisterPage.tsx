import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { authApi } from "../../api/auth";
import { ApiError } from "../../api/client";
import {
  FieldError,
  PasswordRules,
  useCommonPasswords,
} from "../../components/Field";
import { Icon } from "../../components/Icon";
import { currentLanguage } from "../../i18n";
import {
  isCommonPassword,
  LIMITS,
  validateEmail,
  validateName,
  validateNewPassword,
} from "../../validation/rules";
import { useForm } from "../../validation/useForm";
import { AuthError } from "./AuthError";
import { AuthTabs, PasswordField, TextField } from "./AuthParts";

/** Erreurs de l'API qui concernent le mot de passe : affichées sous ce champ. */
export const PASSWORD_CODES = new Set([
  "password_too_short",
  "password_too_long",
  "password_too_common",
  "password_too_simple",
  "password_contains_personal_info",
]);

/** Inscription du client (A-AUTH-01). La réponse est identique que l'adresse soit libre ou non. */
export function RegisterPage() {
  const { t } = useTranslation();
  const common = useCommonPasswords();
  const form = useForm(
    {
      first_name: "",
      last_name: "",
      email: "",
      password: "",
      accept: false as boolean,
      marketing: false as boolean,
    },
    {
      first_name: validateName,
      last_name: validateName,
      email: validateEmail,
      password: (value, all) =>
        validateNewPassword(
          value,
          {
            email: all.email,
            firstName: all.first_name,
            lastName: all.last_name,
          },
          common !== null && isCommonPassword(value, common),
        ),
      accept: (value) => (value ? null : "validation.acceptPrivacy"),
    },
  );
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const { values } = form;

  const submit = form.handleSubmit(async (v) => {
    setBusy(true);
    setError(null);
    try {
      await authApi.register({
        first_name: v.first_name.trim(),
        last_name: v.last_name.trim(),
        email: v.email.trim(),
        password: v.password,
        language: currentLanguage(),
        accept_privacy_policy: true,
        marketing_opt_in: v.marketing,
      });
      setSentTo(v.email.trim());
    } catch (err) {
      if (err instanceof ApiError && PASSWORD_CODES.has(err.code)) {
        form.setServerError("password", `auth.errors.${err.code}`);
        document
          .querySelector<HTMLInputElement>('input[name="password"]')
          ?.focus();
      } else {
        setError(err);
      }
    } finally {
      setBusy(false);
    }
  });

  if (sentTo) {
    return (
      <>
        <h1>{t("auth.register.doneTitle")}</h1>
        <div className="notice notice--ok auth-done" role="status">
          <Icon name="check" />
          <p>{t("auth.register.doneTo", { email: sentTo })}</p>
        </div>
        <ol className="next-steps">
          <li>{t("auth.register.next1")}</li>
          <li>{t("auth.register.next2")}</li>
          <li>{t("auth.register.next3")}</li>
        </ol>
        <p className="auth-card__alt">
          {t("auth.register.noEmail")}{" "}
          <Link to="/verifier-courriel">{t("auth.register.resend")}</Link>
        </p>
        <p className="auth-card__alt">
          <Link to="/connexion">{t("auth.register.haveAccount")}</Link>
        </p>
      </>
    );
  }

  return (
    <>
      <h1>{t("auth.register.title")}</h1>
      <p className="auth-card__lead">{t("auth.register.lead")}</p>
      <AuthTabs />
      <form className="form" noValidate onSubmit={submit}>
        <p className="form__legend">{t("validation.allRequired")}</p>
        <div className="form-row">
          <TextField
            label={t("auth.fields.first_name")}
            autoComplete="given-name"
            required
            limit={LIMITS.nameMax}
            {...form.text("first_name")}
          />
          <TextField
            label={t("auth.fields.last_name")}
            autoComplete="family-name"
            required
            limit={LIMITS.nameMax}
            {...form.text("last_name")}
          />
        </div>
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
        <PasswordField
          label={t("auth.fields.password")}
          autoComplete="new-password"
          required
          {...form.text("password")}
        >
          <PasswordRules
            password={values.password}
            common={common}
            context={{
              email: values.email,
              firstName: values.first_name,
              lastName: values.last_name,
            }}
          />
        </PasswordField>
        <div
          className={`field${form.error("accept") ? " field--invalid" : ""}`}
        >
          <label className="check">
            <input
              type="checkbox"
              name="accept"
              required
              checked={values.accept}
              aria-invalid={form.error("accept") ? true : undefined}
              aria-describedby={
                form.error("accept") ? "accept-error" : undefined
              }
              onChange={(e) => form.set("accept", e.target.checked)}
              onBlur={() => form.blur("accept")}
            />
            <span>
              {t("auth.register.acceptPrivacy")}{" "}
              <Link to="/confidentialite" target="_blank" rel="noopener">
                {t("auth.register.privacyLink")}
              </Link>
            </span>
          </label>
          <FieldError id="accept-error" error={form.error("accept")} />
        </div>
        <label className="check">
          <input
            type="checkbox"
            name="marketing"
            checked={values.marketing}
            onChange={(e) => form.set("marketing", e.target.checked)}
          />
          <span>{t("auth.register.marketing")}</span>
        </label>
        <AuthError error={error} />
        <button
          type="submit"
          className="button button--lg button--block"
          disabled={busy}
          aria-busy={busy}
        >
          {busy && (
            <span className="spinner spinner--light" aria-hidden="true" />
          )}
          {t("auth.register.submit")}
        </button>
      </form>
    </>
  );
}
