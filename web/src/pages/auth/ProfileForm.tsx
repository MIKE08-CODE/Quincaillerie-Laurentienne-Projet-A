import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { CurrentUser } from "../../api/auth";
import { useAuth } from "../../auth/AuthContext";
import { TextField } from "../../components/Field";
import { Icon } from "../../components/Icon";
import { LIMITS, validateName } from "../../validation/rules";
import { useForm } from "../../validation/useForm";

/** Profil client (A-PRV-01) : nom, langue préférée, consentement aux courriels promotionnels. */
export function ProfileForm({ user }: { user: CurrentUser }) {
  const { t, i18n } = useTranslation();
  const { updateProfile } = useAuth();
  const form = useForm(
    {
      first_name: user.first_name,
      last_name: user.last_name,
      language: user.language === "en" ? "en" : ("fr" as string),
      marketing_opt_in: user.marketing_opt_in ?? false,
    },
    { first_name: validateName, last_name: validateName },
  );
  const [state, setState] = useState<"ready" | "saving" | "saved" | "failed">(
    "ready",
  );
  const { values } = form;
  const changed =
    values.first_name.trim() !== user.first_name ||
    values.last_name.trim() !== user.last_name ||
    values.language !== user.language ||
    values.marketing_opt_in !== (user.marketing_opt_in ?? false);

  const save = form.handleSubmit(async (v) => {
    const language = v.language === "en" ? "en" : "fr";
    setState("saving");
    try {
      await updateProfile({
        first_name: v.first_name.trim(),
        last_name: v.last_name.trim(),
        language,
        marketing_opt_in: v.marketing_opt_in,
      });
      await i18n.changeLanguage(language);
      setState("saved");
    } catch {
      setState("failed");
    }
  });

  return (
    <form noValidate onSubmit={save}>
      <fieldset className="plain-fieldset form" disabled={state === "saving"}>
        <legend className="panel-title">{t("profile.title")}</legend>
        <div className="form-row">
          <TextField
            label={t("auth.fields.firstName")}
            autoComplete="given-name"
            required
            limit={LIMITS.nameMax}
            {...form.text("first_name")}
          />
          <TextField
            label={t("auth.fields.lastName")}
            autoComplete="family-name"
            required
            limit={LIMITS.nameMax}
            {...form.text("last_name")}
          />
        </div>
        <label className="field profile-lang">
          <span className="field__label">{t("profile.language")}</span>
          <select
            className="select"
            name="language"
            value={values.language}
            onChange={(e) => form.set("language", e.target.value)}
          >
            <option value="fr">Français</option>
            <option value="en">English</option>
          </select>
        </label>
        <label className="check">
          <input
            name="marketing_opt_in"
            type="checkbox"
            checked={values.marketing_opt_in}
            onChange={(e) => form.set("marketing_opt_in", e.target.checked)}
          />
          <span>{t("profile.marketing")}</span>
        </label>
        <div className="pay__row">
          <button type="submit" className="button" disabled={!changed}>
            {state === "saving" && (
              <span className="spinner spinner--light" aria-hidden="true" />
            )}
            {t("profile.save")}
          </button>
          {state === "saved" && !changed && (
            <span className="inline-status inline-status--ok" role="status">
              <Icon name="check" size={16} /> {t("profile.saved")}
            </span>
          )}
          {changed && (
            <span className="inline-status">{t("profile.unsaved")}</span>
          )}
        </div>
        {state === "failed" && (
          <div className="notice notice--error" role="alert">
            <Icon name="alert" />
            <p>{t("profile.error")}</p>
          </div>
        )}
      </fieldset>
    </form>
  );
}
