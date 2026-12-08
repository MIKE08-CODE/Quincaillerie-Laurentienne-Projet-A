import { useTranslation } from "react-i18next";

import type { AvailabilityStatus } from "../api/catalog";

/**
 * Pastille de disponibilité d'un produit dans un magasin (A-CAT-02).
 *
 * Le texte est traduit (`status.in_stock`, `status.low_stock`, `status.out_of_stock`) et la couleur
 * vient de la classe CSS `badge--<statut>` (vert, ocre ou rouge). Le statut est écrit en toutes
 * lettres : il ne repose pas sur la couleur seule. L'API ne donne jamais les quantités réelles.
 *
 * @param status Statut calculé par l'API : `in_stock`, `low_stock` ou `out_of_stock`.
 */
export function AvailabilityBadge({ status }: { status: AvailabilityStatus }) {
  const { t } = useTranslation();
  return (
    <span className={`badge badge--${status}`}>{t(`status.${status}`)}</span>
  );
}
