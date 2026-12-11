import { type FormEvent, useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { type AdminPage, type AdminProduct, adminApi } from "../../api/admin";
import { ApiError } from "../../api/client";
import { useAuth } from "../../auth/AuthContext";
import { FieldError, TextField } from "../../components/Field";
import { Icon } from "../../components/Icon";
import { Empty, Loading } from "../../components/StatusMessage";
import { formatPrice } from "../../i18n/format";
import { currentLanguage } from "../../i18n";
import {
  LIMITS,
  parsePrice,
  validateImage,
  validateProductName,
} from "../../validation/rules";
import { useForm } from "../../validation/useForm";

const ADMIN_ERRORS = new Set([
  "image_storage_not_configured",
  "image_storage_unavailable",
  "image_too_large",
  "unsupported_image_type",
  "image_type_mismatch",
  "image_dimensions_too_large",
  "image_empty",
  "image_invalid",
  "mfa_required",
  "insufficient_role",
  "not_authenticated",
  "invalid_token",
  "network_error",
]);

function AdminError({ error }: { error: unknown }) {
  const { t } = useTranslation();
  if (!error) return null;
  const raw = error instanceof ApiError ? error.code : "unknown";
  // Un relais (Vercel) peut refuser un fichier trop lourd avant l'API, sans corps JSON : http_413.
  const code = raw === "http_413" ? "image_too_large" : raw;
  return (
    <div className="notice notice--error" role="alert">
      <Icon name="alert" />
      <p>
        {ADMIN_ERRORS.has(code)
          ? t(`admin.errors.${code}`)
          : t("admin.errors.generic", { code })}
      </p>
    </div>
  );
}

/** Édition d'un produit : noms, prix, activation, images (A-ADM-01). */
function ProductEditor({
  product,
  token,
  onSaved,
}: {
  product: AdminProduct;
  token: string;
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  const lang = currentLanguage();
  const form = useForm(
    {
      name_fr: product.name_fr,
      name_en: product.name_en,
      price: (product.price_cents / 100).toFixed(2),
      is_active: product.is_active,
    },
    {
      name_fr: validateProductName,
      name_en: validateProductName,
      price: (value) => {
        const parsed = parsePrice(value);
        return "error" in parsed ? parsed.error : null;
      },
    },
  );
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<unknown>, done: string) {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await action();
      setMessage(done);
      onSaved();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  const save = form.handleSubmit((v) => {
    const parsed = parsePrice(v.price);
    if ("error" in parsed) return;
    return run(
      () =>
        adminApi.update(token, product.id, {
          name_fr: v.name_fr.trim(),
          name_en: v.name_en.trim(),
          price_cents: parsed.cents,
          is_active: v.is_active,
        }),
      t("admin.saved"),
    );
  });

  async function pick(next: File | null) {
    setFile(next);
    setFileError(next ? await validateImage(next) : null);
  }

  function upload(event: FormEvent) {
    event.preventDefault();
    if (!file || fileError) return;
    void run(
      () =>
        adminApi.uploadImage(token, product.id, file, {
          alt_fr: form.values.name_fr.trim(),
          alt_en: form.values.name_en.trim(),
        }),
      t("admin.uploaded"),
    );
  }

  const pricePreview = (() => {
    const parsed = parsePrice(form.values.price);
    return "cents" in parsed ? formatPrice(parsed.cents, lang) : null;
  })();

  return (
    <div className="editor">
      <form
        className="form"
        noValidate
        onSubmit={save}
        aria-label={t("admin.editLabel", { sku: product.sku })}
      >
        <TextField
          label={t("admin.fields.nameFr")}
          lang="fr"
          required
          limit={LIMITS.productNameMax}
          {...form.text("name_fr")}
        />
        <TextField
          label={t("admin.fields.nameEn")}
          lang="en"
          required
          limit={LIMITS.productNameMax}
          {...form.text("name_en")}
        />
        <TextField
          label={t("admin.fields.price")}
          inputMode="decimal"
          autoComplete="off"
          required
          hint={
            pricePreview
              ? t("admin.pricePreview", { price: pricePreview })
              : t("admin.priceHint")
          }
          {...form.text("price")}
        />
        <label className="check">
          <input
            type="checkbox"
            name="is_active"
            checked={form.values.is_active}
            onChange={(e) => form.set("is_active", e.target.checked)}
          />
          <span>{t("admin.fields.active")}</span>
        </label>
        <div>
          <button type="submit" className="button" disabled={busy}>
            {t("admin.save")}
          </button>
        </div>
      </form>
      <div className="form">
        <form className="form" onSubmit={upload}>
          <div className={`field${fileError ? " field--invalid" : ""}`}>
            <label className="field__label" htmlFor={`image-${product.id}`}>
              {t("admin.fields.image")}
            </label>
            <input
              id={`image-${product.id}`}
              className="file-input"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              aria-invalid={fileError ? true : undefined}
              aria-describedby={`image-${product.id}-hint${fileError ? ` image-${product.id}-error` : ""}`}
              onChange={(e) => void pick(e.target.files?.[0] ?? null)}
            />
            <FieldError id={`image-${product.id}-error`} error={fileError} />
            <span id={`image-${product.id}-hint`} className="field__hint">
              {t("admin.imageHint")}
            </span>
          </div>
          <div>
            <button
              type="submit"
              className="button button--outline"
              disabled={busy || !file || fileError !== null}
            >
              {t("admin.upload")}
            </button>
          </div>
        </form>
        {product.images.length > 0 && (
          <ul className="editor__images">
            {product.images.map((image) => (
              <li key={image.id}>
                <a href={image.url} target="_blank" rel="noreferrer">
                  {image.position === 0
                    ? t("admin.imageMain")
                    : t("admin.imageN", { n: image.position + 1 })}
                </a>
                <button
                  type="button"
                  className="button button--ghost button--sm"
                  disabled={busy}
                  onClick={() =>
                    void run(
                      () => adminApi.deleteImage(token, product.id, image.id),
                      t("admin.deleted"),
                    )
                  }
                >
                  {t("admin.deleteImage")}
                </button>
              </li>
            ))}
          </ul>
        )}
        {message && (
          <div className="notice notice--ok" role="status">
            <Icon name="check" />
            <p>{message}</p>
          </div>
        )}
        <AdminError error={error} />
      </div>
    </div>
  );
}

/** Administration du catalogue (A-ADM-01), réservée à l'administrateur avec MFA. */
export function AdminProductsPage() {
  const { t } = useTranslation();
  const { token, user, ready } = useAuth();
  const [page, setPage] = useState(1);
  const [data, setData] = useState<AdminPage | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [open, setOpen] = useState<string | null>(null);
  const lang = currentLanguage();

  const load = useCallback(() => {
    if (!token || user?.role !== "admin") return;
    adminApi
      .products(token, page)
      .then((result) => {
        setData(result);
        setError(null);
      })
      .catch(setError);
  }, [token, user, page]);

  useEffect(load, [load]);

  const band = (subtitle?: string) => (
    <header className="admin-band">
      <div className="admin-band__inner">
        <div>
          <h1>{t("admin.title")}</h1>
          {subtitle && <p>{subtitle}</p>}
        </div>
      </div>
    </header>
  );

  if (!ready)
    return (
      <>
        {band()}
        <div className="admin-content">
          <div className="panel panel--pad">
            <Loading />
          </div>
        </div>
      </>
    );
  if (!user || !token) {
    return (
      <>
        {band()}
        <div className="admin-content">
          <div className="panel panel--pad">
            <Empty icon="lock" message={t("admin.signIn")}>
              <Link to="/connexion?retour=/admin" className="button">
                {t("auth.login.submit")}
              </Link>
            </Empty>
          </div>
        </div>
      </>
    );
  }
  if (user.role !== "admin") {
    return (
      <>
        {band()}
        <div className="admin-content">
          <div className="panel panel--pad">
            <div className="notice notice--error" role="alert">
              <Icon name="lock" />
              <p>{t("admin.errors.insufficient_role")}</p>
            </div>
          </div>
        </div>
      </>
    );
  }

  const pages = data ? Math.max(1, Math.ceil(data.total / data.size)) : 1;
  return (
    <>
      {band(t("admin.lead"))}
      <div className="admin-content">
        <section className="panel panel--pad">
          <div className="panel__head">
            <h2>{t("admin.nav.products")}</h2>
            {data && (
              <p className="small-muted">
                {t("admin.count", { total: data.total })}
              </p>
            )}
          </div>
          <AdminError error={error} />
          {!data && !error && <Loading />}
          {data && (
            <>
              <div className="table-wrap">
                <table className="table admin-table">
                  <thead>
                    <tr>
                      <th scope="col">{t("admin.columns.sku")}</th>
                      <th scope="col">{t("admin.columns.name")}</th>
                      <th scope="col" className="num">
                        {t("admin.columns.price")}
                      </th>
                      <th scope="col">{t("admin.columns.status")}</th>
                      <th scope="col">
                        <span className="visually-hidden">
                          {t("admin.columns.actions")}
                        </span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((product) => (
                      <tr
                        key={product.id}
                        className={open === product.id ? "is-open" : undefined}
                      >
                        <td className="mono">{product.sku}</td>
                        <td>
                          {lang === "en" ? product.name_en : product.name_fr}
                          {open === product.id && (
                            <ProductEditor
                              product={product}
                              token={token}
                              onSaved={load}
                            />
                          )}
                        </td>
                        <td className="num">
                          {formatPrice(product.price_cents, lang)}
                        </td>
                        <td>
                          <span
                            className={`badge ${product.is_active ? "badge--in_stock" : "badge--neutral"}`}
                          >
                            {product.is_active
                              ? t("admin.active")
                              : t("admin.inactive")}
                          </span>
                        </td>
                        <td className="num">
                          <button
                            type="button"
                            className="button button--secondary button--sm"
                            aria-expanded={open === product.id}
                            onClick={() =>
                              setOpen(open === product.id ? null : product.id)
                            }
                          >
                            {open === product.id
                              ? t("admin.close")
                              : t("admin.edit", { sku: product.sku })}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <nav className="pagination" aria-label={t("pagination.label")}>
                <button
                  type="button"
                  className="pagination__item"
                  disabled={page <= 1}
                  aria-label={t("pagination.previous")}
                  onClick={() => setPage(page - 1)}
                >
                  <Icon name="chevronLeft" size={16} />
                </button>
                <span className="small-muted">
                  {t("pagination.page", { page, pages })}
                </span>
                <button
                  type="button"
                  className="pagination__item"
                  disabled={page >= pages}
                  aria-label={t("pagination.next")}
                  onClick={() => setPage(page + 1)}
                >
                  <Icon name="chevronRight" size={16} />
                </button>
              </nav>
            </>
          )}
        </section>
      </div>
    </>
  );
}
