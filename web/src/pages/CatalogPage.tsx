import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";

import { shortStoreName, useStores } from "../shop/StoresContext";

import { catalogApi, type ProductSort } from "../api/catalog";
import { CategoryTree, categoryPath } from "../components/CategoryTree";
import { Icon } from "../components/Icon";
import { Pagination } from "../components/Pagination";
import { ProductGrid, ProductGridSkeleton } from "../components/ProductCard";
import { Empty, ErrorMessage } from "../components/StatusMessage";
import { CategoryTabs, StoreBand } from "../components/StoreBand";
import { useApi } from "../hooks/useApi";
import { useReload } from "../hooks/useReload";
import { currentLanguage } from "../i18n";
import { localized } from "../i18n/format";
import { Breadcrumb } from "../components/Breadcrumb";
import { usePageTitle } from "../routes/RouteEffects";

export const PAGE_SIZE = 24;
const SORTS: ProductSort[] = [
  "newest",
  "price_asc",
  "price_desc",
  "name_asc",
  "name_desc",
];

function readSort(value: string | null): ProductSort {
  return SORTS.includes(value as ProductSort)
    ? (value as ProductSort)
    : "newest";
}

function readPage(value: string | null): number {
  const page = Number(value);
  return Number.isInteger(page) && page >= 1 ? page : 1;
}

/** Catalogue (A-CAT-01) : bande du magasin, onglets, filtres à gauche, grille paginée. */
export function CatalogPage() {
  const { t } = useTranslation();
  const lang = currentLanguage();
  const [params, setParams] = useSearchParams();
  const category = params.get("categorie");
  const sort = readSort(params.get("tri"));
  const page = readPage(params.get("page"));
  const minPrice = readDollars(params.get("prixmin"));
  const maxPrice = readDollars(params.get("prixmax"));
  const storeFilter = params.get("magasin");
  const { list: storeList } = useStores();
  const rangeInvalid =
    minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice;
  const [key, reload] = useReload();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [categoryOpen, setCategoryOpen] = useState(true);

  const categories = useApi((s) => catalogApi.categories(s), []);
  const products = useApi(
    (s) =>
      catalogApi.products(
        {
          page,
          size: PAGE_SIZE,
          sort,
          lang,
          category_id: category ?? undefined,
          min_price_cents: rangeInvalid ? undefined : minPrice,
          max_price_cents: rangeInvalid ? undefined : maxPrice,
          store_id: storeFilter ?? undefined,
        },
        s,
      ),
    [
      page,
      sort,
      lang,
      category,
      minPrice,
      maxPrice,
      rangeInvalid,
      storeFilter,
      key,
    ],
  );

  const tree = categories.status === "success" ? categories.data : [];
  const path = categoryPath(tree, category);
  const current = path[path.length - 1];
  const title = current ? localized(current, "name", lang) : t("catalog.title");
  usePageTitle(current ? title : null);
  const activeCount =
    (category ? 1 : 0) +
    (minPrice !== undefined || maxPrice !== undefined ? 1 : 0) +
    (storeFilter ? 1 : 0);

  function update(changes: Record<string, string | null>) {
    const next = new URLSearchParams(params);
    for (const [name, value] of Object.entries(changes)) {
      if (value === null) next.delete(name);
      else next.set(name, value);
    }
    if (!("page" in changes)) next.delete("page"); // nouveau filtre ou tri : retour à la page 1
    setParams(next);
  }

  function changePage(p: number) {
    update({ page: String(p) });
    document
      .getElementById("catalog-results")
      ?.scrollIntoView?.({ block: "start" });
  }

  return (
    <>
      <StoreBand
        compact
        titleAs="p"
        eyebrow={t("hero.eyebrow")}
        title={t("catalog.bandTitle")}
        lead={t("hero.lead")}
      />
      <CategoryTabs categories={tree} selectedRoot={path[0]?.id ?? null} />

      <div className="container catalog">
        <div>
          <button
            type="button"
            className="button button--secondary button--block filters__toggle"
            aria-expanded={filtersOpen}
            aria-controls="catalog-filters"
            onClick={() => setFiltersOpen((o) => !o)}
          >
            <Icon name="filter" />
            {filtersOpen ? t("catalog.hideFilters") : t("catalog.showFilters")}
            {activeCount > 0 && (
              <span className="count-dot">{activeCount}</span>
            )}
          </button>
          <aside
            id="catalog-filters"
            className="panel filters"
            data-open={filtersOpen}
            aria-label={t("catalog.filters")}
          >
            <div className="filters__head">
              <h2>
                <span className="filters__icon" aria-hidden="true">
                  <Icon name="filter" size={16} />
                </span>
                {t("catalog.filters")}
                {activeCount > 0 && (
                  <span className="count-dot">{activeCount}</span>
                )}
              </h2>
              <button
                type="button"
                className="filters__reset"
                disabled={activeCount === 0 && sort === "newest"}
                onClick={() => setParams(new URLSearchParams())}
              >
                <Icon name="reset" size={14} />
                {t("catalog.reset")}
              </button>
            </div>

            {current && (
              <div className="filters__selection">
                <span className="filters__label">
                  {t("catalog.yourSelection")}
                </span>
                <div className="filters__selected">
                  <span className="filters__selected-path">
                    {path.slice(0, -1).map((node) => (
                      <span key={node.id}>
                        {localized(node, "name", lang)}
                        <Icon name="chevronRight" size={12} />
                      </span>
                    ))}
                    <strong>{title}</strong>
                  </span>
                  <button
                    type="button"
                    className="filters__selected-remove"
                    aria-label={t("catalog.removeFilter", { name: title })}
                    onClick={() => update({ categorie: null })}
                  >
                    <Icon name="close" size={14} />
                  </button>
                </div>
              </div>
            )}

            <section
              className="filters__group"
              aria-labelledby="filters-category"
            >
              <button
                type="button"
                id="filters-category"
                className="filters__group-head"
                aria-expanded={categoryOpen}
                onClick={() => setCategoryOpen((o) => !o)}
              >
                <span className="filters__label">{t("catalog.category")}</span>
                <Icon name="chevronDown" size={16} />
              </button>
              {categoryOpen && (
                <div className="filters__group-body">
                  {categories.status === "success" && (
                    <CategoryTree
                      nodes={categories.data}
                      selected={category}
                      onSelect={(id) => update({ categorie: id })}
                    />
                  )}
                  {categories.status === "loading" && (
                    <div className="skeleton" style={{ height: 220 }} />
                  )}
                  {categories.status === "error" && (
                    <ErrorMessage error={categories.error} />
                  )}
                </div>
              )}
            </section>

            <section className="filters__group" aria-labelledby="filters-price">
              <span id="filters-price" className="filters__label">
                {t("catalog.filterRange.price")}
              </span>
              <div className="filters__group-body filters-row">
                <label className="field">
                  <span className="field__label">
                    {t("catalog.filterRange.min")}
                  </span>
                  <input
                    className="input"
                    type="number"
                    min={0}
                    step={1}
                    inputMode="decimal"
                    defaultValue={params.get("prixmin") ?? ""}
                    onBlur={(e) => update({ prixmin: e.target.value || null })}
                  />
                </label>
                <label className="field">
                  <span className="field__label">
                    {t("catalog.filterRange.max")}
                  </span>
                  <input
                    className="input"
                    type="number"
                    min={0}
                    step={1}
                    inputMode="decimal"
                    defaultValue={params.get("prixmax") ?? ""}
                    onBlur={(e) => update({ prixmax: e.target.value || null })}
                  />
                </label>
              </div>
              {rangeInvalid && (
                <p className="field__error" role="alert">
                  {t("catalog.filterRange.invalidRange")}
                </p>
              )}
            </section>

            <section className="filters__group">
              <label className="field">
                <span className="filters__label">
                  {t("catalog.filterRange.store")}
                </span>
                <select
                  className="input"
                  value={storeFilter ?? ""}
                  onChange={(e) => update({ magasin: e.target.value || null })}
                >
                  <option value="">{t("catalog.filterRange.anyStore")}</option>
                  {storeList.map((store) => (
                    <option key={store.id} value={store.id}>
                      {shortStoreName(store.name)}
                    </option>
                  ))}
                </select>
              </label>
            </section>

            <div className="filters__footer">
              <button
                type="button"
                className="button button--primary button--block"
                onClick={() => {
                  setFiltersOpen(false);
                  document
                    .getElementById("catalog-results")
                    ?.scrollIntoView?.({ block: "start" });
                }}
              >
                {products.status === "success"
                  ? t("catalog.showResults", { count: products.data.total })
                  : t("catalog.hideFilters")}
              </button>
            </div>
          </aside>
        </div>

        <section id="catalog-results" aria-labelledby="catalog-title">
          <Breadcrumb
            items={[
              {
                label: t("nav.catalog"),
                to: path.length ? "/produits" : undefined,
              },
              ...path.map((c, i) => ({
                label: localized(c, "name", lang),
                to:
                  i < path.length - 1
                    ? `/produits?categorie=${c.id}`
                    : undefined,
              })),
            ]}
          />
          <div className="catalog__toolbar">
            <div>
              <h1 id="catalog-title" className="catalog__title">
                {title}
              </h1>
              {products.status === "success" && (
                <p className="catalog__meta">
                  {t("catalog.count", { count: products.data.total })}
                </p>
              )}
            </div>
            <label className="sort">
              {t("catalog.sort")}
              <select
                className="select select--sm"
                value={sort}
                onChange={(e) => update({ tri: e.target.value })}
              >
                {SORTS.map((s) => (
                  <option key={s} value={s}>
                    {t(`catalog.sorts.${s}`)}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {current && (
            <div className="active-filters">
              <span className="active-filters__label">
                {t("catalog.activeFilters")}
              </span>
              <span className="chip chip--soft">
                {title}
                <button
                  type="button"
                  className="chip__remove"
                  aria-label={t("catalog.removeFilter", { name: title })}
                  onClick={() => update({ categorie: null })}
                >
                  <Icon name="close" size={14} />
                </button>
              </span>
            </div>
          )}

          {products.status === "loading" && <ProductGridSkeleton />}
          {products.status === "error" && (
            <ErrorMessage error={products.error} onRetry={reload} />
          )}
          {products.status === "success" && (
            <>
              {products.data.items.length === 0 ? (
                <Empty message={t("catalog.empty")} icon="search" />
              ) : (
                <ProductGrid products={products.data.items} />
              )}
              <Pagination
                page={page}
                size={PAGE_SIZE}
                total={products.data.total}
                onChange={changePage}
              />
            </>
          )}
        </section>
      </div>
    </>
  );
}

/** Montant en dollars saisi dans l'URL (« 25 », « 49.99 ») → cents; absent ou invalide : aucun filtre. */
function readDollars(raw: string | null): number | undefined {
  if (raw === null || raw.trim() === "") return undefined;
  const value = Number(raw.replace(",", "."));
  return Number.isFinite(value) && value >= 0
    ? Math.round(value * 100)
    : undefined;
}
