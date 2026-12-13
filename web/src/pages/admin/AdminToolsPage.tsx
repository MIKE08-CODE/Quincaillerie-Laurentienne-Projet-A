import { type FormEvent, useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { ApiError } from "../../api/client";
import {
  type ImportReport,
  importProducts,
  type PromoCode,
  promoApi,
  type RagDocument,
  ragAdminApi,
} from "../../api/l3";
import { TextField } from "../../components/Field";
import { AdminGate } from "./AdminGate";

function useError() {
  const { t } = useTranslation();
  const [error, setError] = useState<string | null>(null);
  // Stable (useCallback) : sinon `load`, qui en dépend, changerait à chaque rendu et rechargerait en boucle.
  const report = useCallback(
    (reason: unknown) => {
      const code = reason instanceof ApiError ? reason.code : "unknown";
      const message =
        reason instanceof ApiError && reason.message
          ? ` — ${reason.message}`
          : "";
      setError(`${t("admin.errors.generic", { code })}${message}`);
    },
    [t],
  );
  return { error, setError, report };
}

/** Import CSV des produits (A-ADM-06) : essai d'abord, puis importation si le rapport est valide. */
function ProductImport({ token }: { token: string }) {
  const { t } = useTranslation();
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<ImportReport | null>(null);
  const { error, setError, report } = useError();
  const run = (dryRun: boolean) => {
    if (!file) return;
    setError(null);
    importProducts(token, file, dryRun).then(setResult, report);
  };
  return (
    <section className="panel panel--pad stack" aria-labelledby="import-title">
      <h2 id="import-title">{t("tools.import.title")}</h2>
      <p className="section-text">{t("tools.import.lead")}</p>
      <input
        type="file"
        accept=".csv,text/csv"
        aria-label={t("tools.import.file")}
        onChange={(e) => {
          setFile(e.target.files?.[0] ?? null);
          setResult(null);
        }}
      />
      <div className="actions">
        <button
          type="button"
          className="button button--secondary"
          disabled={!file}
          onClick={() => run(true)}
        >
          {t("tools.import.check")}
        </button>
        <button
          type="button"
          className="button"
          disabled={!file || !result?.valid || !result.dry_run}
          onClick={() => run(false)}
        >
          {t("tools.import.run")}
        </button>
      </div>
      {error && (
        <p className="notice notice--error" role="alert">
          {error}
        </p>
      )}
      {result && (
        <div role="status">
          <p
            className={`notice ${result.valid ? "notice--ok" : "notice--error"}`}
          >
            {t(result.dry_run ? "tools.import.checked" : "tools.import.done", {
              created: result.created,
              updated: result.updated,
              errors: result.errors.length,
            })}
          </p>
          {result.errors.length > 0 && (
            <ul className="small-muted">
              {result.errors.map((e) => (
                <li key={`${e.line}-${e.field}-${e.message}`}>
                  {t("tools.import.line", { line: e.line })} · {e.field} :{" "}
                  {e.message}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

/** Codes promotionnels (A-ORD-10). */
function PromoCodes({ token }: { token: string }) {
  const { t } = useTranslation();
  const [codes, setCodes] = useState<PromoCode[]>([]);
  const [form, setForm] = useState({
    code: "",
    percent: "10",
    maxUses: "100",
    days: "30",
  });
  const { error, setError, report } = useError();
  const load = useCallback(
    () => promoApi.codes(token).then(setCodes, report),
    [token, report],
  );
  useEffect(() => {
    void load();
  }, [load]);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    const now = new Date();
    promoApi
      .createCode(token, {
        code: form.code,
        percent_bps: Math.round(Number(form.percent) * 100),
        discount_cents: null,
        starts_at: now.toISOString(),
        ends_at: new Date(
          now.getTime() + Number(form.days) * 86_400_000,
        ).toISOString(),
        max_uses: form.maxUses ? Number(form.maxUses) : null,
      })
      .then(() => {
        setForm({ ...form, code: "" });
        void load();
      }, report);
  };
  return (
    <section className="panel panel--pad stack" aria-labelledby="promo-title">
      <h2 id="promo-title">{t("tools.promo.title")}</h2>
      <form className="filters-row" onSubmit={submit}>
        <TextField
          label={t("tools.promo.code")}
          value={form.code}
          required
          onChange={(e) => setForm({ ...form, code: e.target.value })}
        />
        <TextField
          label={t("tools.promo.percent")}
          type="number"
          min={1}
          max={100}
          value={form.percent}
          onChange={(e) => setForm({ ...form, percent: e.target.value })}
        />
        <TextField
          label={t("tools.promo.maxUses")}
          type="number"
          min={1}
          value={form.maxUses}
          onChange={(e) => setForm({ ...form, maxUses: e.target.value })}
        />
        <TextField
          label={t("tools.promo.days")}
          type="number"
          min={1}
          max={365}
          value={form.days}
          onChange={(e) => setForm({ ...form, days: e.target.value })}
        />
        <button type="submit" className="button">
          {t("tools.promo.create")}
        </button>
      </form>
      {error && (
        <p className="notice notice--error" role="alert">
          {error}
        </p>
      )}
      <ul className="review-list">
        {codes.map((code) => (
          <li key={code.id} className="review">
            <strong>{code.code}</strong> ·{" "}
            {code.percent_bps
              ? `${code.percent_bps / 100} %`
              : `${(code.discount_cents ?? 0) / 100} $`}{" "}
            ·{" "}
            {t("tools.promo.usage", {
              used: code.used_count,
              max: code.max_uses ?? "∞",
            })}{" "}
            ·{" "}
            {code.is_active ? (
              <button
                type="button"
                className="button button--ghost"
                onClick={() =>
                  promoApi.deactivate(token, code.id).then(() => load(), report)
                }
              >
                {t("tools.promo.deactivate")}
              </button>
            ) : (
              t("admin.inactive")
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Documents de l'assistant (A-ADM-05). */
function RagDocuments({ token }: { token: string }) {
  const { t } = useTranslation();
  const [docs, setDocs] = useState<RagDocument[]>([]);
  const [path, setPath] = useState("");
  const [markdown, setMarkdown] = useState("");
  const [saved, setSaved] = useState<string | null>(null);
  const { error, setError, report } = useError();
  const load = useCallback(
    () => ragAdminApi.list(token).then(setDocs, report),
    [token, report],
  );
  useEffect(() => {
    void load();
  }, [load]);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    ragAdminApi.upsert(token, path, markdown).then((r) => {
      setSaved(t(`tools.rag.outcome.${r.outcome}`));
      void load();
    }, report);
  };
  return (
    <section className="panel panel--pad stack" aria-labelledby="rag-title">
      <h2 id="rag-title">{t("tools.rag.title")}</h2>
      <p className="section-text">{t("tools.rag.lead")}</p>
      <ul className="review-list">
        {docs.map((doc) => (
          <li key={doc.id} className="review">
            <strong>{doc.title}</strong> · {doc.source_path} · v{doc.version} ·{" "}
            {t("tools.rag.chunks", { count: doc.chunk_count })}{" "}
            <button
              type="button"
              className="button button--ghost"
              onClick={() =>
                ragAdminApi.remove(token, doc.id).then(() => load(), report)
              }
            >
              {t("tools.rag.remove")}
            </button>
          </li>
        ))}
      </ul>
      <form className="stack" onSubmit={submit}>
        <TextField
          label={t("tools.rag.path")}
          value={path}
          placeholder="politiques/retours-echanges-fr.md"
          required
          onChange={(e) => setPath(e.target.value)}
        />
        <label className="field">
          <span className="field__label">{t("tools.rag.markdown")}</span>
          <textarea
            className="input"
            rows={10}
            value={markdown}
            required
            onChange={(e) => setMarkdown(e.target.value)}
          />
        </label>
        <button type="submit" className="button">
          {t("tools.rag.save")}
        </button>
      </form>
      {saved && (
        <p className="notice notice--ok" role="status">
          {saved}
        </p>
      )}
      {error && (
        <p className="notice notice--error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

/** Outils d'administration L3 : import CSV, codes promotionnels, documents de l'assistant. */
export function AdminToolsPage() {
  const { t } = useTranslation();
  return (
    <AdminGate>
      {({ token }) => (
        <>
          <header className="admin-band">
            <div className="admin-band__inner">
              <div>
                <h1>{t("tools.title")}</h1>
              </div>
            </div>
          </header>
          <div className="admin-content stack">
            <ProductImport token={token} />
            <PromoCodes token={token} />
            <RagDocuments token={token} />
          </div>
        </>
      )}
    </AdminGate>
  );
}
