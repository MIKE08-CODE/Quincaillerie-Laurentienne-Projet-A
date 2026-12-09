/** Catalogue (A-CAT-01) : barre de filtres collante, panneau de filtres et grille paginée. */
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { catalogApi, type ProductSort } from "../api/catalog";
import {
  FilterBar,
  type Filters,
  FilterSheet,
  findPath,
} from "../components/Filters";
import { Header } from "../components/layout";
import { ProductGrid, usePagedProducts } from "../components/ProductGrid";
import { T } from "../components/ui";
import { useAsync } from "../hooks/useAsync";
import { localized } from "../i18n";
import { useApp } from "../state/AppContext";
import { useNav } from "../state/Navigation";
import { colors, gutter } from "../theme/tokens";

export function CatalogScreen({
  categoryId,
  sort = "newest",
}: {
  categoryId: string | null;
  sort?: ProductSort;
}) {
  const { t, lang } = useApp();
  const nav = useNav();
  const defaults: Filters = { categoryId, sort: "newest" };
  const [filters, setFilters] = useState<Filters>({ categoryId, sort });
  const [panel, setPanel] = useState(false);

  const tree = useAsync(() => catalogApi.categories(), []);
  const categories = tree.data ?? [];
  const path = findPath(categories, filters.categoryId);
  const current = path.at(-1) ?? null;
  // Puces de la barre : sous-catégories du rayon de départ tant qu'on y reste, sinon les rayons.
  const barRoot =
    categoryId && path.some((node) => node.id === categoryId)
      ? categoryId
      : null;

  const products = usePagedProducts(
    (page) =>
      catalogApi.products({
        page,
        categoryId: filters.categoryId,
        sort: filters.sort,
        lang,
      }),
    [filters.categoryId, filters.sort, lang],
  );

  const subtitle =
    products.status === "success"
      ? `${t.catalog.count(products.total)} · ${t.catalog.sorts[filters.sort]}`
      : undefined;

  return (
    <View style={styles.screen}>
      <Header
        title={current ? localized(current, "name", lang) : t.catalog.title}
        subtitle={subtitle}
        onBack={nav.back}
      />
      <ProductGrid
        data={products}
        bar={
          <FilterBar
            categories={categories}
            filters={filters}
            rootId={barRoot}
            onChange={setFilters}
            onOpen={() => setPanel(true)}
          />
        }
        header={
          tree.status === "error" ? (
            <T variant="small" color={colors.danger} style={styles.note}>
              {t.catalog.loadError}
            </T>
          ) : undefined
        }
        emptyText={t.catalog.empty}
        errorText={t.catalog.loadError}
        emptyAction={
          filters.categoryId !== categoryId || filters.sort !== "newest"
            ? { label: t.catalog.reset, onPress: () => setFilters(defaults) }
            : undefined
        }
      />
      <FilterSheet
        visible={panel}
        categories={categories}
        filters={filters}
        defaults={{ categoryId: null, sort: "newest" }}
        onApply={setFilters}
        onClose={() => setPanel(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  note: { paddingHorizontal: gutter },
});
