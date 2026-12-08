import { useTranslation } from "react-i18next";

import type { ApiError } from "../api/client";

/**
 * Messages d'état communs à toutes les pages : chargement, erreur, liste vide.
 */

/** « Chargement… », annoncé poliment aux lecteurs d'écran (`role="status"`). */
export function Loading() {
  const { t } = useTranslation();
  return (
    <p className="status status--loading" role="status" aria-live="polite">
      {t("state.loading")}
    </p>
  );
}

/**
 * Message d'erreur traduit, avec un bouton « Réessayer » facultatif (`role="alert"`).
 *
 * Seuls `network_error` (API injoignable) et `rate_limited` (trop de requêtes) ont un message
 * dédié; tout autre code affiche le message générique. Le texte technique de l'API n'est jamais
 * affiché tel quel.
 *
 * @param error   Erreur renvoyée par le client HTTP (son `code` choisit le message).
 * @param onRetry Fonction appelée par « Réessayer »; sans elle, le bouton n'est pas affiché.
 */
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
    <div className="status status--error" role="alert">
      <p>{t(key)}</p>
      {onRetry && (
        <button type="button" className="button" onClick={onRetry}>
          {t("state.retry")}
        </button>
      )}
    </div>
  );
}

/**
 * Message affiché quand une liste est vide.
 *
 * @param message Texte déjà traduit, fourni par la page (p. ex. « Aucun produit »).
 */
export function Empty({ message }: { message: string }) {
  return <p className="status status--empty">{message}</p>;
}
