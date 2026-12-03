import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";

import type { CurrentUser } from "../../api/auth";
import { useAuth } from "../../auth/AuthContext";

export function ProfileForm({ user }: { user: CurrentUser }) {
  const { t, i18n } = useTranslation();
  const { updateProfile } = useAuth();
  const [state, setState] = useState<"ready" | "saving" | "saved" | "failed">(
    "ready",
  );

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const language = values.get("language") === "en" ? "en" : "fr";
    setState("saving");
    try {
      await updateProfile({
        first_name: String(values.get("first_name")).trim(),
        last_name: String(values.get("last_name")).trim(),
        language,
        marketing_opt_in: values.has("marketing_opt_in"),
      });
      await i18n.changeLanguage(language);
      setState("saved");
    } catch {
      setState("failed");
    }
  }

  return (
    <form onSubmit={(event) => void save(event)}>
      <fieldset disabled={state === "saving"}>
        <legend>{t("profile.title")}</legend>
        <p>
          <label>
            {t("auth.fields.firstName")}{" "}
            <input
              name="first_name"
              defaultValue={user.first_name}
              required
              maxLength={80}
            />
          </label>
        </p>
        <p>
          <label>
            {t("auth.fields.lastName")}{" "}
            <input
              name="last_name"
              defaultValue={user.last_name}
              required
              maxLength={80}
            />
          </label>
        </p>
        <p>
          <label>
            {t("profile.language")}{" "}
            <select name="language" defaultValue={user.language}>
              <option value="fr">Français</option>
              <option value="en">English</option>
            </select>
          </label>
        </p>
        <p>
          <label>
            <input
              name="marketing_opt_in"
              type="checkbox"
              defaultChecked={user.marketing_opt_in}
            />{" "}
            {t("profile.marketing")}
          </label>
        </p>
        <button type="submit" className="button">
          {t("profile.save")}
        </button>
        {state === "saved" && <p role="status">{t("profile.saved")}</p>}
        {state === "failed" && <p role="alert">{t("profile.error")}</p>}
      </fieldset>
    </form>
  );
}
