import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import type { SalesBucket } from "./buckets";

export interface ChartSeries {
  id: string;
  label: string;
  color: string;
}

/** Graduations « rondes » de 0 jusqu'au-dessus du maximum (4 intervalles environ). */
function niceTicks(max: number): number[] {
  if (max <= 0) return [0];
  const raw = max / 4;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step =
    [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= raw) ?? raw;
  const ticks: number[] = [];
  let v = 0;
  for (; v <= max + step * 0.001; v += step) ticks.push(v);
  if (v - step < max) ticks.push(v); // la dernière graduation couvre toujours le maximum
  return ticks;
}

/**
 * Ventes par période et par magasin : colonnes groupées sur une seule ligne de base, une couleur
 * fixe par magasin (jamais réattribuée par le filtre). Survol d'une colonne : infobulle avec les
 * montants du groupe. La même information est disponible en tableau (bouton « Tableau »).
 */
export function SalesChart({
  buckets,
  series,
  bucketLabel,
  bucketLongLabel,
  money,
  compactMoney,
  view,
}: {
  buckets: SalesBucket[];
  series: ChartSeries[];
  bucketLabel: (bucket: SalesBucket) => string;
  bucketLongLabel: (bucket: SalesBucket) => string;
  money: (cents: number) => string;
  compactMoney: (cents: number) => string;
  view: "chart" | "table";
}) {
  const { t } = useTranslation();
  const [active, setActive] = useState<number | null>(null);
  const tooltipId = useId();

  const max = Math.max(
    0,
    ...buckets.flatMap((b) => series.map((s) => b.byStore[s.id] ?? 0)),
  );
  const ticks = niceTicks(max);
  const top = ticks[ticks.length - 1] || 1;

  if (view === "table") {
    return (
      <div className="table-wrap">
        <table className="table dash-table">
          <caption className="visually-hidden">
            {t("admin.dashboard.sales.tableCaption")}
          </caption>
          <thead>
            <tr>
              <th scope="col">{t("admin.dashboard.sales.period")}</th>
              {series.map((s) => (
                <th key={s.id} scope="col" className="num">
                  {s.label}
                </th>
              ))}
              <th scope="col" className="num">
                {t("admin.dashboard.sales.total")}
              </th>
            </tr>
          </thead>
          <tbody>
            {buckets.map((b) => (
              <tr key={b.start.toISOString()}>
                <th scope="row">{bucketLongLabel(b)}</th>
                {series.map((s) => (
                  <td key={s.id} className="num">
                    {money(b.byStore[s.id] ?? 0)}
                  </td>
                ))}
                <td className="num strong">
                  {money(
                    series.reduce((sum, s) => sum + (b.byStore[s.id] ?? 0), 0),
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  const current = active === null ? null : buckets[active];
  return (
    <div className="bars" onMouseLeave={() => setActive(null)}>
      <ul className="bars__axis" aria-hidden="true">
        {ticks
          .slice()
          .reverse()
          .map((tick) => (
            <li key={tick} style={{ bottom: `${(tick / top) * 100}%` }}>
              <span>{compactMoney(tick)}</span>
            </li>
          ))}
      </ul>
      <div
        className="bars__plot"
        role="img"
        aria-label={t("admin.dashboard.sales.chartLabel")}
      >
        {buckets.map((b, i) => (
          <div
            key={b.start.toISOString()}
            className={`bars__group${active !== null && active !== i ? " is-dimmed" : ""}`}
            onMouseEnter={() => setActive(i)}
            aria-describedby={active === i ? tooltipId : undefined}
          >
            <div className="bars__marks">
              {series.map((s) => (
                <span
                  key={s.id}
                  className="bars__bar"
                  style={{
                    height: `${((b.byStore[s.id] ?? 0) / top) * 100}%`,
                    background: s.color,
                  }}
                />
              ))}
            </div>
            <span className="bars__label">{bucketLabel(b)}</span>
          </div>
        ))}
        {current && active !== null && (
          <div
            id={tooltipId}
            role="tooltip"
            className={`bars__tip${active >= buckets.length / 2 ? " is-left" : ""}`}
            style={{ left: `${((active + 0.5) / buckets.length) * 100}%` }}
          >
            <p className="bars__tip-title">{bucketLongLabel(current)}</p>
            <dl>
              {series.map((s) => (
                <div key={s.id}>
                  <dt>
                    <i style={{ background: s.color }} aria-hidden="true" />
                    {s.label}
                  </dt>
                  <dd>{money(current.byStore[s.id] ?? 0)}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </div>
    </div>
  );
}
