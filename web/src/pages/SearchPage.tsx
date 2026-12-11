import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router-dom";

import { catalogApi } from "../api/catalog";
import { Pagination } from "../components/Pagination";
import { ProductGrid, ProductGridSkeleton } from "../components/ProductCard";
import { Empty, ErrorMessage } from "../components/StatusMessage";
import { useApi } from "../hooks/useApi";
import { useReload } from "../hooks/useReload";
import { PAGE_SIZE } from "./CatalogPage";
import { Breadcrumb } from "../components/Breadcrumb";
import { usePageTitle } from "../routes/RouteEffects";

/** Recherche plein texte FR/EN (A-CAT-03). */
export function SearchPage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const q = (params.get("q") ?? "").trim();
  usePageTitle(q ? t("search.title", { q }) : null);
  const page = Math.max(1, Number(params.get("page")) || 1);
  const [key, reload] = useReload();
  const results = useApi(
    (s) =>
      q ? catalogApi.search(q, page, PAGE_SIZE, s) : Promise.resolve(null),
    [q, page, key],
  );

  if (!q)
    return (
      <div className="container page">
        <Breadcrumb items={[{ label: t("search.eyebrow") }]} />
        <Empty message={t("search.prompt")} icon="search" />
      </div>
    );

  return (
    <section className="container page">
      <Breadcrumb
        items={[
          { label: t("nav.catalog"), to: "/produits" },
          { label: t("search.eyebrow") },
        ]}
      />
      <div className="page-head">
        <div>
          <p className="eyebrow">{t("search.eyebrow")}</p>
          <h1 style={{ marginTop: 8 }}>{t("search.title", { q })}</h1>
          {results.status === "success" && results.data && (
            <p>{t("catalog.count", { count: results.data.total })}</p>
          )}
        </div>
        <Link to="/produits" className="button button--secondary">
          {t("home.seeAll")}
        </Link>
      </div>
      {results.status === "loading" && <ProductGridSkeleton />}
      {results.status === "error" && (
        <ErrorMessage error={results.error} onRetry={reload} />
      )}
      {results.status === "success" && results.data && (
        <>
          {results.data.items.length === 0 ? (
            <Empty
              icon="search"
              title={t("search.emptyTitle")}
              message={t("search.empty", { q })}
            />
          ) : (
            <ProductGrid products={results.data.items} />
          )}
          <Pagination
            page={page}
            size={PAGE_SIZE}
            total={results.data.total}
            onChange={(p) => setParams({ q, page: String(p) })}
          />
        </>
      )}
    </section>
  );
}
