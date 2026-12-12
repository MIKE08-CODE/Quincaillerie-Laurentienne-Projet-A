import QRCode from "qrcode";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";

import { adminApi } from "../../api/admin";
import { useAuth } from "../../auth/AuthContext";
import { Loading } from "../../components/StatusMessage";
import { validateOtp } from "../../validation/rules";
import { useForm } from "../../validation/useForm";
import { AuthError } from "./AuthError";
import { TextField } from "./AuthParts";

/**
 * Configuration de la MFA TOTP du personnel (A-AUTH-06), avec le jeton limité reçu à la connexion.
 * La clé n'est affichée qu'ici, n'est jamais stockée par le site et disparaît après l'activation.
 */
export function MfaSetupPage() {
  const { t } = useTranslation();
  const { setupToken, signIn } = useAuth();
  const navigate = useNavigate();
  const [secret, setSecret] = useState<{
    secret: string;
    otpauth_uri: string;
  } | null>(null);
  const form = useForm({ code: "" }, { code: validateOtp });
  const [qr, setQr] = useState<{ uri: string; image: string } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const started = useRef(false); // une seule demande de clé, même en StrictMode

  useEffect(() => {
    if (!setupToken || started.current) return;
    started.current = true;
    adminApi.mfaSetup(setupToken).then(setSecret).catch(setError);
  }, [setupToken]);

  // Code QR de l'adresse otpauth, généré dans le navigateur : la clé ne quitte jamais la page.
  const otpauthUri = secret?.otpauth_uri;
  useEffect(() => {
    if (!otpauthUri) return;
    let active = true;
    QRCode.toDataURL(otpauthUri, {
      errorCorrectionLevel: "M",
      margin: 2,
      width: 240,
    })
      .then((image) => {
        if (active) setQr({ uri: otpauthUri, image });
      })
      .catch(() => undefined); // sans code QR, la saisie manuelle de la clé reste possible
    return () => {
      active = false;
    };
  }, [otpauthUri]);
  // L'image n'est affichée que pour la clé courante (jamais celle d'une clé précédente).
  const qrImage = secret && qr?.uri === secret.otpauth_uri ? qr.image : null;

  const submit = form.handleSubmit(async ({ code }) => {
    if (!setupToken) return;
    setBusy(true);
    setError(null);
    try {
      const result = await adminApi.mfaEnable(setupToken, code);
      setSecret(null);
      await signIn(result.access_token);
      navigate("/compte");
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  });

  if (!setupToken) {
    return (
      <>
        <h1>{t("mfa.title")}</h1>
        <p className="auth-card__lead">
          {t("mfa.signInFirst")}{" "}
          <Link to="/connexion">{t("auth.login.submit")}</Link>
        </p>
      </>
    );
  }

  return (
    <>
      <h1>{t("mfa.title")}</h1>
      <p className="auth-card__lead">{t("mfa.intro")}</p>
      {!secret && !error && <Loading />}
      {secret && qrImage && (
        <figure className="mfa-qr">
          <img src={qrImage} alt={t("mfa.qrAlt")} width={200} height={200} />
          <figcaption>{t("mfa.qrHelp")}</figcaption>
        </figure>
      )}
      {secret && (
        <dl className="secret-box">
          <div>
            <dt>{t("mfa.secret")}</dt>
            <dd>
              <code data-testid="mfa-secret">{secret.secret}</code>
            </dd>
          </div>
          <div>
            <dt>{t("mfa.uri")}</dt>
            <dd>
              <code>{secret.otpauth_uri}</code>
            </dd>
          </div>
        </dl>
      )}
      <form className="form" noValidate onSubmit={submit}>
        <TextField
          label={t("auth.fields.mfaCode")}
          className="input otp"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="\d{6}"
          maxLength={6}
          required
          {...form.text("code")}
          onChange={(e) =>
            form.set("code", e.target.value.replace(/\D/g, "").slice(0, 6))
          }
        />
        <AuthError error={error} />
        <button
          type="submit"
          className="button button--lg button--block"
          disabled={busy || !secret}
        >
          {t("mfa.enable")}
        </button>
      </form>
    </>
  );
}
