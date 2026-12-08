import { useTranslation } from "react-i18next";

import type { AvailabilityStatus } from "../api/catalog";

/** Pastille « En stock », « Stock faible » ou « Rupture » (A-CAT-02). */
export function AvailabilityBadge({ status }: { status: AvailabilityStatus }) {
  const { t } = useTranslation();
  return (
    <span className={`badge badge--${status}`}>{t(`status.${status}`)}</span>
  );
}
