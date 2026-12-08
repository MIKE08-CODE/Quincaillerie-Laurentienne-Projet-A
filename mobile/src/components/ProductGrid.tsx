/**
 * Liste de produits paginée (accueil, catalogue, recherche) : en-tête libre, barre de filtres
 * collante en haut de l'écran pendant le défilement, grille de deux colonnes et chargement
 * progressif en fin de liste.
 */
import {
  type DependencyList,
  type ReactElement,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  View,
} from "react-native";

import type { Page, ProductSummary } from "../api/catalog";
import { apiErrorText, useApp } from "../state/AppContext";
import { useNav } from "../state/Navigation";
import { colors, gutter, space } from "../theme/tokens";
import { useBottomSpace } from "./layout";
import { ProductTile } from "./ProductTile";
import { EmptyState, ErrorState, Loading } from "./ui";

type State = {
  status: "loading" | "error" | "success";
  items: ProductSummary[];
  total: number;
  page: number;
  error?: unknown;
  more: "idle" | "loading" | "error";
};

export function usePagedProducts(
  load: (page: number) => Promise<Page<ProductSummary>>,
  deps: DependencyList,
) {
  const [state, setState] = useState<State>({
    status: "loading",
    items: [],
    total: 0,
    page: 1,
    more: "idle",
  });
  const [key, setKey] = useState(0);
  const generation = useRef(0);
  const loader = useRef(load);
  loader.current = load;

  useEffect(() => {
    const current = ++generation.current;
    setState({ status: "loading", items: [], total: 0, page: 1, more: "idle" });
    loader.current(1).then(
      (page) =>
        current === generation.current &&
        setState({
          status: "success",
          items: page.items,
          total: page.total,
          page: 1,
          more: "idle",
        }),
      (error: unknown) =>
        current === generation.current &&
        setState({
          status: "error",
          items: [],
          total: 0,
          page: 1,
          error,
          more: "idle",
        }),
    );
  }, [...deps, key]);

  const latest = useRef(state);
  latest.current = state;

  const loadMore = useCallback(() => {
    const s = latest.current;
    if (
      s.status !== "success" ||
      s.more === "loading" ||
      s.items.length >= s.total
    )
      return;
    const current = generation.current;
    const next = s.page + 1;
    latest.current = { ...s, more: "loading" };
    setState(latest.current);
    loader.current(next).then(
      (page) =>
        current === generation.current &&
        setState((prev) => ({
          ...prev,
          items: [
            ...prev.items,
            ...page.items.filter((p) => !prev.items.some((q) => q.id === p.id)),
          ],
          total: page.total,
          page: next,
          more: "idle",
        })),
      () =>
        current === generation.current &&
        setState((prev) => ({ ...prev, more: "error" })),
    );
  }, []);

  return { ...state, loadMore, reload: () => setKey((k) => k + 1) };
}

type Row =
  | { key: "top" }
  | { key: "bar" }
  | { key: "after" }
  | { key: "state" }
  | { key: string; pair: ProductSummary[] };

export function ProductGrid({
  data,
  header,
  bar,
  afterBar,
  emptyText,
  errorText,
  emptyAction,
  onRefresh,
  footer,
  paged = true,
}: {
  data: ReturnType<typeof usePagedProducts>;
  /** Contenu au-dessus de la liste, qui défile normalement. */
  header?: ReactElement;
  /** Barre collante (filtres) : reste visible en haut pendant le défilement. */
  bar?: ReactElement;
  /** Contenu entre la barre et la grille (p. ex. une sélection mise en avant). */
  afterBar?: ReactElement;
  emptyText: string;
  errorText: string;
  emptyAction?: { label: string; onPress: () => void };
  onRefresh?: () => void;
  /** Sous la grille, une fois les produits affichés (p. ex. « Voir les N produits »). */
  footer?: ReactElement;
  /** Faux : la liste montre un aperçu et ne charge pas la suite en fin de défilement. */
  paged?: boolean;
}) {
  const { t } = useApp();
  const nav = useNav();
  const bottom = useBottomSpace();
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (data.status !== "loading") setRefreshing(false);
  }, [data.status]);

  let state: ReactElement | null = null;
  if (data.status === "loading") state = <Loading />;
  else if (data.status === "error")
    state = (
      <ErrorState
        message={apiErrorText(t, data.error, errorText)}
        onRetry={data.reload}
      />
    );
  else if (data.items.length === 0)
    state = <EmptyState icon="box" title={emptyText} action={emptyAction} />;

  const rows: Row[] = [];
  if (header) rows.push({ key: "top" });
  if (bar) rows.push({ key: "bar" });
  if (afterBar) rows.push({ key: "after" });
  if (state) rows.push({ key: "state" });
  else
    for (let i = 0; i < data.items.length; i += 2)
      rows.push({
        key: data.items[i]!.id,
        pair: data.items.slice(i, i + 2),
      });

  return (
    <FlatList
      data={rows}
      keyExtractor={(row) => row.key}
      style={styles.list}
      contentContainerStyle={[styles.content, { paddingBottom: bottom }]}
      stickyHeaderIndices={bar ? [header ? 1 : 0] : undefined}
      renderItem={({ item }) => {
        if (item.key === "top") return header ?? null;
        if (item.key === "bar") return bar ?? null;
        if (item.key === "after") return afterBar ?? null;
        if (!("pair" in item)) return state;
        return (
          <View style={styles.row}>
            {item.pair.map((product) => (
              <ProductTile
                key={product.id}
                product={product}
                onPress={() => nav.push({ name: "product", id: product.id })}
                style={styles.cell}
              />
            ))}
            {item.pair.length === 1 && <View style={styles.cell} />}
          </View>
        );
      }}
      onEndReachedThreshold={0.5}
      onEndReached={paged ? data.loadMore : undefined}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            (onRefresh ?? data.reload)();
          }}
          tintColor={colors.green900}
          colors={[colors.green900]}
        />
      }
      ListFooterComponent={
        data.more === "loading" ? (
          <ActivityIndicator style={styles.footer} color={colors.green900} />
        ) : data.more === "error" ? (
          <View style={styles.footer}>
            <ErrorState
              message={t.common.networkError}
              onRetry={data.loadMore}
            />
          </View>
        ) : !state && footer ? (
          footer
        ) : undefined
      }
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      showsVerticalScrollIndicator={false}
    />
  );
}

const styles = StyleSheet.create({
  list: { flex: 1, backgroundColor: colors.bg },
  content: { flexGrow: 1 },
  row: {
    flexDirection: "row",
    gap: space.md,
    paddingHorizontal: gutter,
    marginBottom: space.md,
  },
  cell: { flex: 1 },
  footer: { paddingVertical: space.xl },
});
