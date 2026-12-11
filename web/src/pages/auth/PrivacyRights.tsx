import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { ApiError } from "../../api/client";
import { privacyApi } from "../../api/l3";
import { useAuth } from "../../auth/AuthContext";
import { PasswordField } from "../../components/Field";

/** Droits Loi 25 du client : exportation (A-PRV-02) et suppression du compte (A-PRV-03). */
export function PrivacyRights({ token }: { token: string }) {
  const { t } = useTranslation();
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const describe = (reason: unknown) => {
    const code = reason instanceof ApiError ? reason.code : "unknown";
    return t(`privacyRights.errors.${code}`, {
      defaultValue: t("admin.errors.generic", { code }),
    });
  };

  const download = async () => {
    setError(null);
    try {
      const blob = await privacyApi.exportData(token);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "mes-donnees-quincaillerie-laurentienne.json";
      link.click();
      URL.revokeObjectURL(url);
      setMessage(t("privacyRights.exported"));
    } catch (reason) {
      setError(describe(reason));
    }
  };

  const remove = async (event: FormEvent) => {
    event.preventDefault();
    if (!confirmed || !password) return;
    setBusy(true);
    setError(null);
    try {
      await privacyApi.deleteAccount(token, password);
      setPassword("");
      await signOut();
      navigate("/");
    } catch (reason) {
      setError(describe(reason));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      className="panel panel--pad stack section-gap"
      aria-labelledby="privacy-rights"
    >
      <h2 id="privacy-rights">{t("privacyRights.title")}</h2>
      <p className="section-text">{t("privacyRights.lead")}</p>
      <button
        type="button"
        className="button button--secondary"
        onClick={() => void download()}
      >
        {t("privacyRights.export")}
      </button>
      {message && (
        <p className="notice notice--ok" role="status">
          {message}
        </p>
      )}
      <form className="stack" onSubmit={(event) => void remove(event)}>
        <h3>{t("privacyRights.delete")}</h3>
        <p className="section-text">{t("privacyRights.deleteLead")}</p>
        <PasswordField
          label={t("privacyRights.password")}
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <label className="check">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(event) => setConfirmed(event.target.checked)}
          />
          {t("privacyRights.confirm")}
        </label>
        {error && (
          <p className="notice notice--error" role="alert">
            {error}
          </p>
        )}
        <button
          type="submit"
          className="button button--danger"
          disabled={!confirmed || !password || busy}
        >
          {t("privacyRights.deleteSubmit")}
        </button>
      </form>
    </section>
  );
}
