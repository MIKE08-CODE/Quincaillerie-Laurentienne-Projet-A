import { type FormEvent, useCallback, useEffect, useState } from "react";
import { type TFunction } from "i18next";
import { useTranslation } from "react-i18next";

import { ApiError } from "../../api/client";
import type { Page } from "../../api/orders";
import {
  STAFF_PER_PAGE,
  type StaffMember,
  type StaffRole,
  staffApi,
} from "../../api/l3";
import { TextField } from "../../components/Field";
import { Pagination } from "../../components/Pagination";
import { Empty, Loading } from "../../components/StatusMessage";
import { shortStoreName, useStores } from "../../shop/StoresContext";
import { AdminGate } from "./AdminGate";

const ROLES: StaffRole[] = ["clerk", "manager", "admin"];

function errorText(t: TFunction, error: unknown): string {
  const code = error instanceof ApiError ? error.code : "unknown";
  const known = t(`staff.errors.${code}`, { defaultValue: "" });
  return known || t("admin.errors.generic", { code });
}

function StoreChoices({
  value,
  onChange,
}: {
  value: string[];
  onChange: (ids: string[]) => void;
}) {
  const { t } = useTranslation();
  const { list } = useStores();
  return (
    <fieldset className="field">
      <legend className="field__label">{t("staff.stores")}</legend>
      {list.map((store) => (
        <label key={store.id} className="check">
          <input
            type="checkbox"
            checked={value.includes(store.id)}
            onChange={(event) =>
              onChange(
                event.target.checked
                  ? [...value, store.id]
                  : value.filter((id) => id !== store.id),
              )
            }
          />
          {shortStoreName(store.name)}
        </label>
      ))}
    </fieldset>
  );
}

function CreateStaff({
  token,
  onCreated,
}: {
  token: string;
  onCreated: () => void;
}) {
  const { t } = useTranslation();
  const [form, setForm] = useState({
    email: "",
    first_name: "",
    last_name: "",
    language: "fr" as "fr" | "en",
    role: "clerk" as StaffRole,
    store_ids: [] as string[],
  });
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState(false);
  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setDone(false);
    staffApi
      .create(token, form)
      .then(() => {
        setError(null);
        setDone(true);
        setForm({ ...form, email: "", first_name: "", last_name: "" });
        onCreated();
      })
      .catch(setError);
  };

  return (
    <form className="panel panel--pad stack" onSubmit={submit} noValidate>
      <h2>{t("staff.create")}</h2>
      <TextField
        label={t("auth.fields.email")}
        type="email"
        autoComplete="off"
        required
        value={form.email}
        onChange={(e) => set({ email: e.target.value })}
      />
      <TextField
        label={t("auth.fields.firstName")}
        required
        value={form.first_name}
        onChange={(e) => set({ first_name: e.target.value })}
      />
      <TextField
        label={t("auth.fields.lastName")}
        required
        value={form.last_name}
        onChange={(e) => set({ last_name: e.target.value })}
      />
      <label className="field">
        <span className="field__label">{t("staff.role")}</span>
        <select
          className="input"
          value={form.role}
          onChange={(e) => set({ role: e.target.value as StaffRole })}
        >
          {ROLES.map((role) => (
            <option key={role} value={role}>
              {t(`auth.roles.${role}`)}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span className="field__label">{t("language.label")}</span>
        <select
          className="input"
          value={form.language}
          onChange={(e) => set({ language: e.target.value as "fr" | "en" })}
        >
          <option value="fr">Français</option>
          <option value="en">English</option>
        </select>
      </label>
      <StoreChoices
        value={form.store_ids}
        onChange={(store_ids) => set({ store_ids })}
      />
      {error ? (
        <p className="notice notice--error" role="alert">
          {errorText(t, error)}
        </p>
      ) : null}
      {done && (
        <p className="notice notice--ok" role="status">
          {t("staff.invited")}
        </p>
      )}
      <button type="submit" className="button">
        {t("staff.createSubmit")}
      </button>
    </form>
  );
}

function StaffRow({
  member,
  token,
  onChanged,
}: {
  member: StaffMember;
  token: string;
  onChanged: () => void;
}) {
  const { t } = useTranslation();
  const { find } = useStores();
  const [error, setError] = useState<unknown>(null);
  const run = (action: Promise<unknown>) =>
    action.then(() => {
      setError(null);
      onChanged();
    }, setError);

  return (
    <tr>
      <td>
        <strong>
          {member.first_name} {member.last_name}
        </strong>
        <br />
        <span className="muted">{member.email}</span>
      </td>
      <td>
        <select
          className="input"
          aria-label={t("staff.role")}
          value={member.role}
          onChange={(e) =>
            run(
              staffApi.update(token, member.id, {
                role: e.target.value as StaffRole,
              }),
            )
          }
        >
          {ROLES.map((role) => (
            <option key={role} value={role}>
              {t(`auth.roles.${role}`)}
            </option>
          ))}
        </select>
      </td>
      <td>
        {member.store_ids
          .map((id) => shortStoreName(find(id)?.name ?? id))
          .join(", ") || "—"}
      </td>
      <td>{member.mfa_enabled ? t("staff.mfaOn") : t("staff.mfaOff")}</td>
      <td>
        <span
          className={`pill ${member.is_active ? "pill--ok" : "pill--muted"}`}
        >
          {member.is_active ? t("admin.active") : t("admin.inactive")}
        </span>
      </td>
      <td className="actions">
        <button
          type="button"
          className="button button--ghost"
          onClick={() =>
            run(staffApi.setActive(token, member.id, !member.is_active))
          }
        >
          {member.is_active ? t("staff.deactivate") : t("staff.reactivate")}
        </button>
        {member.is_active && (
          <button
            type="button"
            className="button button--ghost"
            onClick={() => run(staffApi.invite(token, member.id))}
          >
            {t("staff.invite")}
          </button>
        )}
        {error ? (
          <span className="field__error" role="alert">
            {errorText(t, error)}
          </span>
        ) : null}
      </td>
    </tr>
  );
}

function StaffAdmin({ token }: { token: string }) {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [data, setData] = useState<Page<StaffMember> | null>(null);
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(() => {
    staffApi
      .list(token, { page, q: q.trim() || undefined })
      .then((result) => {
        setData(result);
        setError(null);
      })
      .catch(setError);
  }, [token, page, q]);
  useEffect(load, [load]);

  return (
    <>
      <header className="admin-band">
        <div className="admin-band__inner">
          <div>
            <h1>{t("staff.title")}</h1>
            <p>{t("staff.lead")}</p>
          </div>
        </div>
      </header>
      <div className="admin-content admin-split">
        <section className="panel panel--pad">
          <TextField
            label={t("staff.search")}
            type="search"
            value={q}
            onChange={(e) => {
              setPage(1);
              setQ(e.target.value);
            }}
          />
          {error ? (
            <p className="notice notice--error" role="alert">
              {errorText(t, error)}
            </p>
          ) : null}
          {!data ? (
            <Loading />
          ) : data.items.length === 0 ? (
            <Empty icon="search" message={t("staff.empty")} />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>{t("staff.columns.person")}</th>
                    <th>{t("staff.role")}</th>
                    <th>{t("staff.stores")}</th>
                    <th>MFA</th>
                    <th>{t("staff.columns.state")}</th>
                    <th>
                      <span className="visually-hidden">
                        {t("staff.columns.actions")}
                      </span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((member) => (
                    <StaffRow
                      key={member.id}
                      member={member}
                      token={token}
                      onChanged={load}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {data && (
            <Pagination
              page={page}
              size={STAFF_PER_PAGE}
              total={data.total}
              onChange={setPage}
            />
          )}
        </section>
        <CreateStaff token={token} onCreated={load} />
      </div>
    </>
  );
}

/** Comptes du personnel : création, rôle, magasins, désactivation (A-ADM-02). */
export function AdminStaffPage() {
  return <AdminGate>{({ token }) => <StaffAdmin token={token} />}</AdminGate>;
}
