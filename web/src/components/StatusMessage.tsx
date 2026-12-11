import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import type { ApiError } from "../api/client";
import { Icon, type IconName } from "./Icon";

/** Indicateur de chargement annoncé poliment aux lecteurs d'écran. */
export function Loading({ label }: { label?: string }) {
  const { t } = useTranslation();
  return (
    <p className="loading-line" role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      {label ?? t("state.loading")}
    </p>
  );
}

/** Erreur d'API traduite d'après son code stable, avec bouton « Réessayer » facultatif. */
export function ErrorMessage({
  error,
  onRetry,
}: {
  error: ApiError;
  onRetry?: () => void;
}) {
  const { t } = useTranslation();
  const key = ["network_error", "rate_limited"].includes(error.code)
    ? `state.${error.code}`
    : "state.error";
  return (
    <div className="notice notice--error" role="alert">
      <Icon name="alert" />
      <div className="notice__body">
        <p>{t(key)}</p>
        {onRetry && (
          <button
            type="button"
            className="button button--secondary button--sm"
            onClick={onRetry}
          >
            {t("state.retry")}
          </button>
        )}
      </div>
    </div>
  );
}

/** État vide : icône, message, et action facultative. */
export function Empty({
  message,
  title,
  icon = "box",
  children,
}: {
  message: string;
  title?: string;
  icon?: IconName;
  children?: ReactNode;
}) {
  return (
    <div className="empty">
      <Icon name={icon} size={30} strokeWidth={1.5} />
      {title && <strong>{title}</strong>}
      <p>{message}</p>
      {children}
    </div>
  );
}
