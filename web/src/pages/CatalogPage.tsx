import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";

import { catalogApi, type ProductSort } from "../api/catalog";
import { CategoryTree } from "../components/CategoryTree";
import { Pagination } from "../components/Pagination";
import { ProductGrid } from "../components/ProductCard";
import { Empty, ErrorMessage, Loading } from "../components/StatusMessage";
import { useApi } from "../hooks/useApi";
import { useReload } from "../hooks/useReload";
import { currentLanguage } from "../i18n";

/** Produits par page dans le catalogue; réutilisé par SearchPage. */
export const PAGE_SIZE = 24;
/** Tris proposés : sert à la fois à valider `?tri=` et à remplir le menu déroulant. */
const SORTS: ProductSort[] = [
  "newest",
  "price_asc",
  "price_desc",
  "name_asc",
  "name_desc",
];

/** Valeur de `?tri=` si elle est connue, sinon « nouveautés » (une URL modifiée à la main reste valide). */
function readSort(value: string | null): ProductSort {
  return SORTS.includes(value as ProductSort)
    ? (value as ProductSort)
    : "newest";
}

/** Valeur de `?page=` si c'est un entier >= 1, sinon 1 (protège contre `?page=abc` ou `-3`). */
function readPage(value: string | null): number {
  const page = Number(value);
  return Number.isInteger(page) && page >= 1 ? page : 1;
}

/**
 * Catalogue `/produits?categorie=&tri=&page=` (A-CAT-01) : catégories à gauche, produits paginés.
 *
 * Le filtre, le tri et la page sont gardés dans l'URL, pas dans un état React : le lien peut être
 * partagé, le bouton Précédent du navigateur fonctionne et un rechargement conserve la vue.
 * Les produits sont rechargés quand la page, le tri, la langue (tri par nom) ou la catégorie change,
 * ou quand l'utilisateur clique sur « Réessayer » (`key`).
 */
export function CatalogPage() {
  const { t } = useTranslation();
  const lang = currentLanguage();
  const [params, setParams] = useSearchParams();
  const category = params.get("categorie");
  const sort = readSort(params.get("tri"));
  const page = readPage(params.get("page"));
  const [key, reload] = useReload();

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
        },
        s,
      ),
    [page, sort, lang, category, key],
  );

  /**
   * Met à jour les paramètres de l'URL : `null` retire un paramètre, une chaîne le remplace.
   * Changer de filtre ou de tri ramène à la page 1.
   */
  function update(changes: Record<string, string | null>) {
    const next = new URLSearchParams(params);
    for (const [name, value] of Object.entries(changes)) {
      if (value === null) next.delete(name);
      else next.set(name, value);
    }
    if (!("page" in changes)) next.delete("page"); // nouveau filtre ou tri : retour à la page 1
    setParams(next);
  }

  return (
    <div className="catalog">
      <aside className="catalog__aside">
        {categories.status === "success" && (
          <CategoryTree
            nodes={categories.data}
            selected={category}
            onSelect={(id) => update({ categorie: id })}
          />
        )}
        {categories.status === "error" && (
          <ErrorMessage error={categories.error} />
        )}
      </aside>

      <section className="catalog__content">
        <div className="toolbar">
          <h1>{t("catalog.title")}</h1>
          <label className="toolbar__sort">
            {t("catalog.sort")}
            <select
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

        {products.status === "loading" && <Loading />}
        {products.status === "error" && (
          <ErrorMessage error={products.error} onRetry={reload} />
        )}
        {products.status === "success" && (
          <>
            <p className="toolbar__count">
              {t("catalog.count", { count: products.data.total })}
            </p>
            {products.data.items.length === 0 ? (
              <Empty message={t("catalog.empty")} />
            ) : (
              <ProductGrid products={products.data.items} />
            )}
            <Pagination
              page={page}
              size={PAGE_SIZE}
              total={products.data.total}
              onChange={(p) => update({ page: String(p) })}
            />
          </>
        )}
      </section>
    </div>
  );
}
