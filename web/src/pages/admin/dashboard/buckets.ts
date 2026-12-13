import type { DashboardReport } from "../../../api/adminDashboard";

export type Period = 7 | 28;

export interface SalesBucket {
  /** Premier jour couvert (minuit, heure locale). */
  start: Date;
  /** Dernier jour couvert (identique à `start` pour un regroupement par jour). */
  end: Date;
  /** Ventes nettes hors taxes, en cents, par magasin. */
  byStore: Record<string, number>;
}

/** « 2026-12-08 » → date locale (sans décalage de fuseau). */
export function parseDay(iso: string): Date {
  const [y = 0, m = 1, d = 1] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/**
 * Regroupe les ventes quotidiennes de l'API : par jour sur 7 jours, par semaine sur 28 jours.
 * Les jours manquants comptent pour zéro (l'API renvoie déjà une ligne par jour et par magasin).
 */
export function toBuckets(
  report: DashboardReport,
  period: Period,
): SalesBucket[] {
  const days = [...new Set(report.sales.map((s) => s.date))].sort();
  const step = period === 7 ? 1 : 7;
  const buckets: SalesBucket[] = [];
  for (let i = 0; i < days.length; i += step) {
    const group = days.slice(i, i + step);
    const first = group[0];
    const lastDay = group[group.length - 1];
    if (!first || !lastDay) continue;
    const byStore: Record<string, number> = {};
    for (const row of report.sales) {
      if (row.date >= first && row.date <= lastDay)
        byStore[row.store_id] = (byStore[row.store_id] ?? 0) + row.sales_cents;
    }
    buckets.push({ start: parseDay(first), end: parseDay(lastDay), byStore });
  }
  return buckets;
}
