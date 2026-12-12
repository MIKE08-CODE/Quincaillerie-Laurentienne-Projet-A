import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { type AuditEvent, auditApi } from "../../api/l3";
import type { Page } from "../../api/orders";
import { Pagination } from "../../components/Pagination";
import { ApiError } from "../../api/client";
import { Empty, ErrorMessage, Loading } from "../../components/StatusMessage";
import { AdminGate } from "./AdminGate";

const ACTIONS = [
  "price_changed",
  "product_updated",
  "staff_created",
  "role_changed",
  "stores_changed",
  "staff_deactivated",
  "staff_reactivated",
  "stock_adjusted",
  "adjustment_decided",
  "transfer_decided",
  "return_recorded",
] as const;

function describe(event: AuditEvent): string {
  const d = event.details;
  if ("before" in d && "after" in d)
    return `${String(d.before)} → ${String(d.after)}`;
  return Object.entries(d)
    .filter(([key]) => !key.endsWith("_id") && key !== "lines")
    .map(
      ([key, value]) =>
        `${key}: ${Array.isArray(value) ? value.join(", ") : String(value)}`,
    )
    .join(" · ");
}

function Audit({ token }: { token: string }) {
  const { t, i18n } = useTranslation();
  const [page, setPage] = useState(1);
  const [action, setAction] = useState("");
  const [since, setSince] = useState("");
  const [data, setData] = useState<Page<AuditEvent> | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    auditApi
      .list(token, {
        page,
        action: action || undefined,
        since: since ? new Date(`${since}T00:00:00`).toISOString() : undefined,
      })
      .then((result) => {
        setData(result);
        setError(null);
      })
      .catch(setError);
  }, [token, page, action, since]);

  const when = new Intl.DateTimeFormat(
    i18n.language === "en" ? "en-CA" : "fr-CA",
    {
      dateStyle: "medium",
      timeStyle: "short",
    },
  );

  return (
    <>
      <header className="admin-band">
        <div className="admin-band__inner">
          <div>
            <h1>{t("audit.title")}</h1>
            <p>{t("audit.lead")}</p>
          </div>
        </div>
      </header>
      <div className="admin-content">
        <section className="panel panel--pad">
          <div className="filters-row">
            <label className="field">
              <span className="field__label">{t("audit.action")}</span>
              <select
                className="input"
                value={action}
                onChange={(e) => {
                  setPage(1);
                  setAction(e.target.value);
                }}
              >
                <option value="">{t("audit.all")}</option>
                {ACTIONS.map((key) => (
                  <option key={key} value={key}>
                    {t(`audit.actions.${key}`)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field__label">{t("audit.since")}</span>
              <input
                className="input"
                type="date"
                value={since}
                onChange={(e) => {
                  setPage(1);
                  setSince(e.target.value);
                }}
              />
            </label>
          </div>
          {error ? (
            <ErrorMessage
              error={
                error instanceof ApiError
                  ? error
                  : new ApiError(0, "unknown", "")
              }
            />
          ) : !data ? (
            <Loading />
          ) : data.items.length === 0 ? (
            <Empty icon="search" message={t("audit.empty")} />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>{t("audit.when")}</th>
                    <th>{t("audit.who")}</th>
                    <th>{t("audit.action")}</th>
                    <th>{t("audit.target")}</th>
                    <th>{t("audit.details")}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((event) => (
                    <tr key={event.id}>
                      <td>{when.format(new Date(event.created_at))}</td>
                      <td>{event.actor_name ?? t("audit.system")}</td>
                      <td>
                        {t(`audit.actions.${event.action}`, {
                          defaultValue: event.action,
                        })}
                      </td>
                      <td>
                        {t(`audit.targets.${event.target_type}`, {
                          defaultValue: event.target_type,
                        })}
                        {typeof event.details.sku === "string"
                          ? ` ${event.details.sku}`
                          : ""}
                      </td>
                      <td className="muted">{describe(event)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {data && (
            <Pagination
              page={page}
              size={25}
              total={data.total}
              onChange={setPage}
            />
          )}
        </section>
      </div>
    </>
  );
}

/** Journal d'audit filtrable (A-ADM-04). */
export function AdminAuditPage() {
  return <AdminGate>{({ token }) => <Audit token={token} />}</AdminGate>;
}
