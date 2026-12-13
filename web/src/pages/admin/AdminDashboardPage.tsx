import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import {
  type DashboardReport,
  type InventoryItem,
  LIVE_ORDER_STATUSES,
  loadDashboard,
  loadLiveSnapshot,
  type LiveSnapshot,
} from "../../api/adminDashboard";
import type { Store } from "../../api/catalog";
import { Icon } from "../../components/Icon";
import { type ApiState, useApi } from "../../hooks/useApi";
import { currentLanguage, type Language } from "../../i18n";
import { useStores } from "../../shop/StoresContext";
import { AdminGate } from "./AdminGate";
import { type Period, type SalesBucket, toBuckets } from "./dashboard/buckets";
import { type ChartSeries, SalesChart } from "./dashboard/SalesChart";

/**
 * Couleur fixe de chaque magasin, dans l'ordre de la liste de l'API (jamais réattribuée par le filtre).
 * Palette validée (dataviz/validate_palette.js, mode clair) : bande de clarté, saturation et
 * séparation daltonisme conformes; l'ocre a un contraste < 3:1, compensé par la légende, l'infobulle
 * et la vue tableau.
 */
const STORE_COLORS = ["#2A8461", "#2F78C8", "#DB8A2C", "#7A5BC7"];
const AT_RISK_SHOWN = 6;

export function shortStoreName(name: string): string {
  return name.replace(/^Quincaillerie Laurentienne\s*[—–-]\s*/u, "");
}

function useFormatters(lang: Language) {
  return useMemo(() => {
    const locale = lang === "en" ? "en-CA" : "fr-CA";
    const whole = new Intl.NumberFormat(locale, {
      style: "currency",
      currency: "CAD",
      maximumFractionDigits: 0,
    });
    const cents = new Intl.NumberFormat(locale, {
      style: "currency",
      currency: "CAD",
    });
    const compact = new Intl.NumberFormat(locale, {
      style: "currency",
      currency: "CAD",
      notation: "compact",
      maximumFractionDigits: 1,
    });
    const count = new Intl.NumberFormat(locale);
    const delta = new Intl.NumberFormat(locale, {
      style: "percent",
      maximumFractionDigits: 1,
      minimumFractionDigits: 1,
      signDisplay: "exceptZero",
    });
    const weekday = new Intl.DateTimeFormat(locale, { weekday: "short" });
    const longDay = new Intl.DateTimeFormat(locale, {
      weekday: "long",
      day: "numeric",
      month: "long",
    });
    const dayMonth = new Intl.DateTimeFormat(locale, {
      day: "numeric",
      month: "short",
    });
    const clock = new Intl.DateTimeFormat(locale, {
      hour: "numeric",
      minute: "2-digit",
    });
    const capitalize = (text: string) =>
      text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
    const sameDay = (b: SalesBucket) => b.start.getTime() === b.end.getTime();
    return {
      money: (value: number) => whole.format(value / 100),
      moneyCents: (value: number) => cents.format(value / 100),
      compactMoney: (value: number) =>
        value === 0 ? "0" : compact.format(value / 100),
      count: (value: number) => count.format(value),
      time: (date: Date) => clock.format(date),
      delta: (now: number, before: number) =>
        before > 0 ? delta.format(now / before - 1) : null,
      bucketLabel: (b: SalesBucket) =>
        sameDay(b)
          ? capitalize(weekday.format(b.start).replace(".", ""))
          : dayMonth.format(b.start).replace(".", ""),
      bucketLongLabel: (b: SalesBucket) =>
        sameDay(b)
          ? capitalize(longDay.format(b.start))
          : `${dayMonth.format(b.start)} – ${dayMonth.format(b.end)}`,
    };
  }, [lang]);
}

type Formatters = ReturnType<typeof useFormatters>;

function Kpi({
  label,
  value,
  note,
  tone = "neutral",
}: {
  label: string;
  value: string | null;
  note: string | null;
  tone?: "up" | "down" | "warn" | "neutral";
}) {
  return (
    <div className="dash-kpi">
      <dt>{label}</dt>
      <dd className="dash-kpi__value">
        {value ?? <span className="skeleton skeleton--value" />}
      </dd>
      <dd className={`dash-kpi__note dash-kpi__note--${tone}`}>
        {note ??
          (value === null ? (
            <span className="skeleton skeleton--line" />
          ) : null)}
      </dd>
    </div>
  );
}

function LoadError({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="notice notice--error" role="alert">
      <Icon name="alert" />
      <p>
        {t("admin.dashboard.loadError")}{" "}
        <button type="button" className="link-button" onClick={onRetry}>
          {t("admin.dashboard.retry")}
        </button>
      </p>
    </div>
  );
}

function downloadCsv(rows: InventoryItem[], stores: Store[], lang: Language) {
  const name = (id: string) =>
    shortStoreName(stores.find((s) => s.id === id)?.name ?? id);
  const header =
    lang === "en"
      ? ["Store", "SKU", "Product", "Available", "Reorder threshold", "Status"]
      : ["Magasin", "SKU", "Produit", "Disponible", "Seuil", "Statut"];
  const quote = (value: string | number) =>
    `"${String(value).replace(/"/g, '""')}"`;
  const lines = [
    header,
    ...rows.map((r) => [
      name(r.store_id),
      r.sku,
      lang === "en" ? r.name_en : r.name_fr,
      r.available,
      r.reorder_threshold,
      r.status,
    ]),
  ].map((line) => line.map(quote).join(","));
  const blob = new Blob(["﻿" + lines.join("\r\n")], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `stock-a-risque-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

type Row = { key: string; label: string; value: number | null };

function StatusRows({ rows, muted }: { rows: Row[]; muted?: boolean }) {
  const fmt = useFormatters(currentLanguage());
  const max = Math.max(1, ...rows.map((r) => r.value ?? 0));
  return (
    <ul className={`status-list${muted ? " status-list--muted" : ""}`}>
      {rows.map((r) => (
        <li key={r.key} className="status-row">
          <span className="status-row__label">{r.label}</span>
          <span className="status-row__value">
            {r.value === null ? (
              <span className="skeleton skeleton--num" />
            ) : (
              fmt.count(r.value)
            )}
          </span>
          <span className="status-row__track" aria-hidden="true">
            <span
              className="status-row__fill"
              style={{
                width: `${r.value ? Math.max(2, (r.value / max) * 100) : 0}%`,
              }}
            />
          </span>
        </li>
      ))}
    </ul>
  );
}

function OrdersByStatus({
  live,
  report,
  periodLabel,
}: {
  live: LiveSnapshot | null;
  report: DashboardReport | null;
  periodLabel: string;
}) {
  const { t } = useTranslation();
  const counts = report?.status_counts;
  return (
    <section className="panel dash-panel" aria-labelledby="dash-status">
      <header className="dash-panel__head">
        <h2 id="dash-status">{t("admin.dashboard.orders.title")}</h2>
      </header>
      <p className="dash-group-label">{t("admin.dashboard.orders.toHandle")}</p>
      <StatusRows
        rows={LIVE_ORDER_STATUSES.map((status) => ({
          key: status,
          label: t(`admin.dashboard.orders.${status}`),
          value: live ? live.orders[status] : null,
        }))}
      />
      <p className="dash-group-label">{periodLabel}</p>
      <StatusRows
        muted
        rows={[
          {
            key: "picked_up",
            label: t("admin.dashboard.orders.picked_up"),
            value: counts ? (counts.picked_up ?? 0) : null,
          },
          {
            key: "cancelled",
            label: t("admin.dashboard.orders.cancelled"),
            value: counts
              ? (counts.cancelled ?? 0) + (counts.refunded ?? 0)
              : null,
          },
          {
            key: "expired",
            label: t("admin.dashboard.orders.expired"),
            value: counts ? (counts.expired ?? 0) : null,
          },
        ]}
      />
    </section>
  );
}

function AtRisk({
  state,
  stores,
  onRetry,
}: {
  state: ApiState<LiveSnapshot>;
  stores: Store[];
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  const lang = currentLanguage();
  const items = state.status === "success" ? state.data.atRisk : [];
  const storeName = (id: string) =>
    shortStoreName(stores.find((s) => s.id === id)?.name ?? "");
  return (
    <section className="panel dash-panel" aria-labelledby="dash-risk">
      <header className="dash-panel__head">
        <div className="dash-panel__heading">
          <h2 id="dash-risk">{t("admin.dashboard.risk.title")}</h2>
          <p className="dash-panel__sub">{t("admin.dashboard.risk.sub")}</p>
        </div>
        <button
          type="button"
          className="button button--secondary button--sm"
          disabled={items.length === 0}
          onClick={() => downloadCsv(items, stores, lang)}
        >
          {t("admin.dashboard.risk.export")}
        </button>
      </header>
      {state.status === "loading" && (
        <ul className="risk-list" aria-busy="true">
          {Array.from({ length: 4 }, (_, i) => (
            <li key={i} className="risk-row">
              <span className="skeleton skeleton--line" />
              <span className="skeleton skeleton--num" />
            </li>
          ))}
        </ul>
      )}
      {state.status === "error" && <LoadError onRetry={onRetry} />}
      {state.status === "success" && items.length === 0 && (
        <p className="dash-empty">
          <Icon name="check" />
          {t("admin.dashboard.risk.none")}
        </p>
      )}
      {items.length > 0 && (
        <>
          <ul className="risk-list">
            {items.slice(0, AT_RISK_SHOWN).map((item) => (
              <li
                key={`${item.store_id}:${item.product_id}`}
                className="risk-row"
              >
                <div className="risk-row__main">
                  <p className="risk-row__name">
                    {lang === "en" ? item.name_en : item.name_fr}
                  </p>
                  <p className="risk-row__meta">
                    {storeName(item.store_id)} ·{" "}
                    <span className="mono">{item.sku}</span>
                  </p>
                </div>
                <p
                  className={`risk-row__level${item.available === 0 ? " is-out" : ""}`}
                >
                  {item.available === 0
                    ? t("admin.dashboard.risk.out")
                    : t("admin.dashboard.risk.level", {
                        available: item.available,
                        threshold: item.reorder_threshold,
                      })}
                </p>
              </li>
            ))}
          </ul>
          {items.length > AT_RISK_SHOWN && (
            <p className="dash-panel__foot">
              {t("admin.dashboard.risk.more", {
                count: items.length - AT_RISK_SHOWN,
              })}
            </p>
          )}
        </>
      )}
    </section>
  );
}

function TopProducts({
  report,
  fmt,
}: {
  report: DashboardReport | null;
  fmt: Formatters;
}) {
  const { t } = useTranslation();
  const lang = currentLanguage();
  const products = report?.top_products ?? [];
  return (
    <section className="panel dash-panel" aria-labelledby="dash-top">
      <header className="dash-panel__head">
        <h2 id="dash-top">{t("admin.dashboard.top.title")}</h2>
        <Link to="/admin/produits" className="dash-link">
          {t("admin.dashboard.top.all")}
          <Icon name="arrowRight" size={16} />
        </Link>
      </header>
      {report && products.length === 0 ? (
        <p className="dash-quiet">{t("admin.dashboard.top.none")}</p>
      ) : (
        <div className="table-wrap">
          <table className="table dash-table">
            <thead>
              <tr>
                <th scope="col">{t("admin.dashboard.top.product")}</th>
                <th scope="col" className="hide-sm">
                  {t("admin.columns.sku")}
                </th>
                <th scope="col" className="num">
                  {t("admin.dashboard.top.units")}
                </th>
                <th scope="col" className="num">
                  {t("admin.dashboard.top.sales")}
                </th>
              </tr>
            </thead>
            <tbody aria-busy={!report}>
              {report
                ? products.map((p, i) => (
                    <tr key={p.product_id}>
                      <td>
                        <span className="rank" aria-hidden="true">
                          {i + 1}
                        </span>
                        {lang === "en" ? p.name_en : p.name_fr}
                      </td>
                      <td className="mono hide-sm">{p.sku}</td>
                      <td className="num">{fmt.count(p.units)}</td>
                      <td className="num strong">{fmt.money(p.sales_cents)}</td>
                    </tr>
                  ))
                : Array.from({ length: 4 }, (_, i) => (
                    <tr key={i}>
                      <td>
                        <span className="skeleton skeleton--line" />
                      </td>
                      <td className="hide-sm">
                        <span className="skeleton skeleton--num" />
                      </td>
                      <td className="num">
                        <span className="skeleton skeleton--num" />
                      </td>
                      <td className="num">
                        <span className="skeleton skeleton--num" />
                      </td>
                    </tr>
                  ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Dashboard({ token }: { token: string }) {
  const { t } = useTranslation();
  const lang = currentLanguage();
  const fmt = useFormatters(lang);
  const { list: stores } = useStores();
  const [storeFilter, setStoreFilter] = useState<string>("all");
  const [period, setPeriod] = useState<Period>(7);
  const [view, setView] = useState<"chart" | "table">("chart");
  const [attempt, setAttempt] = useState(0);
  const retry = () => setAttempt((n) => n + 1);

  const allIds = useMemo(() => stores.map((s) => s.id), [stores]);
  const selectedIds = useMemo(
    () =>
      storeFilter === "all"
        ? allIds
        : allIds.filter((id) => id === storeFilter),
    [allIds, storeFilter],
  );
  const series: ChartSeries[] = useMemo(
    () =>
      stores
        .map((s, i) => ({
          id: s.id,
          label: shortStoreName(s.name),
          color: STORE_COLORS[i % STORE_COLORS.length] ?? "#2A8461",
        }))
        .filter((s) => selectedIds.includes(s.id)),
    [stores, selectedIds],
  );
  const idsKey = selectedIds.join(",");
  const waiting = () => new Promise<never>(() => undefined); // liste des magasins pas encore reçue
  const live = useApi(
    (signal) =>
      selectedIds.length
        ? loadLiveSnapshot(token, selectedIds, signal)
        : waiting(),
    [token, idsKey, attempt],
  );
  const reportState = useApi(
    (signal) =>
      selectedIds.length
        ? loadDashboard(token, period, selectedIds, signal)
        : waiting(),
    [token, idsKey, period, attempt],
  );
  const snapshot = live.status === "success" ? live.data : null;
  const report = reportState.status === "success" ? reportState.data : null;
  const totals = report?.totals;
  const buckets = useMemo(
    () => (report ? toBuckets(report, period) : []),
    [report, period],
  );
  const hasSales = (totals?.sales_cents ?? 0) > 0;
  const loadedAt = useMemo(() => (report ? new Date() : null), [report]);

  const vsPrevious = (now: number, before: number) => {
    const value = fmt.delta(now, before);
    return value
      ? t("admin.dashboard.kpi.vsPrevious", { delta: value })
      : t("admin.dashboard.kpi.noPrevious");
  };
  const tone = (now: number, before: number) =>
    before === 0 ? "neutral" : now >= before ? "up" : "down";
  const scopeLabel =
    storeFilter === "all"
      ? t("admin.dashboard.allStores")
      : (series[0]?.label ?? "");
  const failed = reportState.status === "error";

  return (
    <>
      <header className="dash-band">
        <div className="dash-band__inner">
          <div className="dash-band__title">
            <h1>{t("admin.dashboard.title")}</h1>
            <p>
              {t(`admin.dashboard.period.${period}`)} · {scopeLabel}
              {loadedAt && (
                <>
                  {" "}
                  ·{" "}
                  {t("admin.dashboard.updatedAt", {
                    time: fmt.time(loadedAt),
                  })}
                </>
              )}
            </p>
          </div>
          <div className="dash-filters">
            <div
              className="dash-stores"
              role="group"
              aria-label={t("admin.dashboard.storeFilter")}
            >
              {[{ id: "all", label: t("admin.dashboard.all") }]
                .concat(
                  stores.map((s) => ({
                    id: s.id,
                    label: shortStoreName(s.name),
                  })),
                )
                .map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    className="dash-stores__item"
                    aria-pressed={storeFilter === option.id}
                    onClick={() => setStoreFilter(option.id)}
                  >
                    {option.label}
                  </button>
                ))}
            </div>
            <label className="dash-period">
              <span className="visually-hidden">
                {t("admin.dashboard.periodLabel")}
              </span>
              <select
                value={period}
                onChange={(e) => setPeriod(Number(e.target.value) as Period)}
              >
                <option value={7}>{t("admin.dashboard.periodOption.7")}</option>
                <option value={28}>
                  {t("admin.dashboard.periodOption.28")}
                </option>
              </select>
              <Icon name="chevronDown" size={16} />
            </label>
            <button
              type="button"
              className="dash-refresh"
              onClick={retry}
              aria-label={t("admin.dashboard.refresh")}
              title={t("admin.dashboard.refresh")}
            >
              <Icon name="reset" size={18} />
            </button>
          </div>
        </div>
      </header>

      <div className="dash-body">
        <dl className="dash-kpis">
          <Kpi
            label={t("admin.dashboard.kpi.sales")}
            value={totals ? fmt.money(totals.sales_cents) : failed ? "—" : null}
            note={
              totals
                ? vsPrevious(totals.sales_cents, totals.previous_sales_cents)
                : null
            }
            tone={
              totals
                ? tone(totals.sales_cents, totals.previous_sales_cents)
                : "neutral"
            }
          />
          <Kpi
            label={t("admin.dashboard.kpi.orders")}
            value={totals ? fmt.count(totals.orders) : failed ? "—" : null}
            note={
              totals ? vsPrevious(totals.orders, totals.previous_orders) : null
            }
            tone={
              totals ? tone(totals.orders, totals.previous_orders) : "neutral"
            }
          />
          <Kpi
            label={t("admin.dashboard.kpi.basket")}
            value={
              totals
                ? fmt.moneyCents(totals.average_basket_cents)
                : failed
                  ? "—"
                  : null
            }
            note={
              totals
                ? vsPrevious(
                    totals.average_basket_cents,
                    totals.previous_average_basket_cents,
                  )
                : null
            }
            tone={
              totals
                ? tone(
                    totals.average_basket_cents,
                    totals.previous_average_basket_cents,
                  )
                : "neutral"
            }
          />
          <Kpi
            label={t("admin.dashboard.kpi.lowStock")}
            value={
              snapshot
                ? fmt.count(snapshot.lowStockTotal + snapshot.outOfStockTotal)
                : live.status === "error"
                  ? "—"
                  : null
            }
            note={
              snapshot
                ? snapshot.outOfStockTotal > 0
                  ? t("admin.dashboard.kpi.outOfStock", {
                      count: snapshot.outOfStockTotal,
                    })
                  : t("admin.dashboard.kpi.noneOut")
                : live.status === "error"
                  ? t("admin.dashboard.kpi.unavailable")
                  : null
            }
            tone={snapshot && snapshot.outOfStockTotal > 0 ? "warn" : "neutral"}
          />
        </dl>

        {failed && <LoadError onRetry={retry} />}

        <div className="dash-grid">
          <section
            className="panel dash-panel dash-panel--chart"
            aria-labelledby="dash-sales"
          >
            <header className="dash-panel__head">
              <div className="dash-panel__heading">
                <h2 id="dash-sales">
                  {t(
                    `admin.dashboard.sales.title${period === 7 ? "Daily" : "Weekly"}`,
                  )}
                </h2>
                <p className="dash-panel__sub">
                  {t("admin.dashboard.sales.net")}
                </p>
              </div>
              <div className="dash-panel__tools">
                {series.length > 1 && (
                  <ul
                    className="legend"
                    aria-label={t("admin.dashboard.sales.legend")}
                  >
                    {series.map((s) => (
                      <li key={s.id}>
                        <i style={{ background: s.color }} aria-hidden="true" />
                        {s.label}
                      </li>
                    ))}
                  </ul>
                )}
                <div
                  className="view-toggle"
                  role="group"
                  aria-label={t("admin.dashboard.sales.view")}
                >
                  <button
                    type="button"
                    aria-pressed={view === "chart"}
                    onClick={() => setView("chart")}
                  >
                    {t("admin.dashboard.sales.chart")}
                  </button>
                  <button
                    type="button"
                    aria-pressed={view === "table"}
                    onClick={() => setView("table")}
                  >
                    {t("admin.dashboard.sales.table")}
                  </button>
                </div>
              </div>
            </header>
            {!report ? (
              <div className="bars bars--loading" aria-busy="true">
                <span className="skeleton" />
              </div>
            ) : (
              <div className="bars-wrap">
                <SalesChart
                  buckets={buckets}
                  series={series}
                  view={view}
                  bucketLabel={fmt.bucketLabel}
                  bucketLongLabel={fmt.bucketLongLabel}
                  money={fmt.money}
                  compactMoney={fmt.compactMoney}
                />
                {!hasSales && view === "chart" && (
                  <p className="bars__empty">
                    {t("admin.dashboard.sales.none")}
                  </p>
                )}
              </div>
            )}
          </section>

          <OrdersByStatus
            live={snapshot}
            report={report}
            periodLabel={t(`admin.dashboard.orders.over.${period}`)}
          />

          <TopProducts report={report} fmt={fmt} />

          <AtRisk state={live} stores={stores} onRetry={retry} />
        </div>
      </div>
    </>
  );
}

/** Tableau de bord de l'administration (maquette « Web · Tableau de bord admin »), données réelles. */
export function AdminDashboardPage() {
  return <AdminGate>{({ token }) => <Dashboard token={token} />}</AdminGate>;
}
