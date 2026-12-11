/** Suivi des commandes (A-ORD-07) : liste paginée, du plus récent au plus ancien. */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  View,
} from "react-native";

import {
  commerce,
  type OrderStatus,
  type OrderSummary,
  shortStoreName,
} from "../api/commerce";
import { Icon } from "../components/Icon";
import { Header, useBottomSpace } from "../components/layout";
import {
  EmptyState,
  ErrorState,
  Loading,
  PressableCard,
  T,
} from "../components/ui";
import { formatDay, formatPrice } from "../i18n";
import { apiErrorText, useApp } from "../state/AppContext";
import { useNav } from "../state/Navigation";
import { colors, gutter, radius, space } from "../theme/tokens";

export const STATUS_TONE: Record<OrderStatus, { bg: string; fg: string }> = {
  pending_payment: { bg: colors.warnBg, fg: colors.warn },
  paid: { bg: colors.green50, fg: colors.green800 },
  preparing: { bg: colors.green50, fg: colors.green800 },
  ready_for_pickup: { bg: colors.green900, fg: colors.onGreen },
  picked_up: { bg: colors.surface2, fg: colors.ink2 },
  cancelled: { bg: colors.dangerBg, fg: colors.danger },
  refunded: { bg: colors.surface2, fg: colors.ink2 },
  expired: { bg: colors.surface2, fg: colors.muted },
};

export function StatusPill({ status }: { status: OrderStatus }) {
  const { t } = useApp();
  const tone = STATUS_TONE[status];
  return (
    <View style={[styles.pill, { backgroundColor: tone.bg }]}>
      <T variant="caption" color={tone.fg} style={styles.pillText}>
        {t.orders.status[status]}
      </T>
    </View>
  );
}

export function OrdersScreen() {
  const { t, user, sessionReady } = useApp();
  const nav = useNav();

  if (!sessionReady) return <Loading />;
  if (!user) {
    return (
      <View style={styles.screen}>
        <Header title={t.orders.title} />
        <EmptyState
          icon="receipt"
          title={t.orders.signInTitle}
          text={t.orders.signInText}
          action={{
            label: t.auth.signIn,
            onPress: () =>
              nav.open({ name: "auth", mode: "signIn", reason: "orders" }),
          }}
        />
      </View>
    );
  }
  return <OrderList />;
}

function OrderList() {
  const { t, lang } = useApp();
  const nav = useNav();
  const bottom = useBottomSpace();
  const [items, setItems] = useState<OrderSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<"loading" | "error" | "ready">(
    "loading",
  );
  const [error, setError] = useState<unknown>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [more, setMore] = useState(false);
  const generation = useRef(0);

  const load = useCallback(async (mode: "first" | "refresh") => {
    const current = ++generation.current;
    if (mode === "first") setStatus("loading");
    else setRefreshing(true);
    try {
      const result = await commerce.orders(1);
      if (current !== generation.current) return;
      setItems(result.items);
      setTotal(result.total);
      setPage(1);
      setStatus("ready");
    } catch (e) {
      if (current !== generation.current) return;
      setError(e);
      if (mode === "first") setStatus("error");
    } finally {
      if (current === generation.current) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load("first");
  }, [load]);

  async function loadMore() {
    if (more || items.length >= total || status !== "ready") return;
    setMore(true);
    const current = generation.current;
    try {
      const result = await commerce.orders(page + 1);
      if (current !== generation.current) return;
      setItems((prev) => [
        ...prev,
        ...result.items.filter((o) => !prev.some((p) => p.id === o.id)),
      ]);
      setTotal(result.total);
      setPage(page + 1);
    } catch {
      // nouvel essai au prochain défilement
    } finally {
      setMore(false);
    }
  }

  return (
    <View style={styles.screen}>
      <Header title={t.orders.title} />
      {status === "loading" && <Loading />}
      {status === "error" && (
        <ErrorState
          message={apiErrorText(t, error, t.orders.loadError)}
          onRetry={() => void load("first")}
        />
      )}
      {status === "ready" && (
        <FlatList
          data={items}
          keyExtractor={(o) => o.id}
          contentContainerStyle={[styles.list, { paddingBottom: bottom }]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void load("refresh")}
              tintColor={colors.green900}
              colors={[colors.green900]}
            />
          }
          ListEmptyComponent={
            <EmptyState icon="receipt" title={t.orders.empty} />
          }
          onEndReached={() => void loadMore()}
          onEndReachedThreshold={0.3}
          ListFooterComponent={
            more ? (
              <ActivityIndicator color={colors.green900} style={styles.more} />
            ) : undefined
          }
          renderItem={({ item }) => (
            <PressableCard
              onPress={() => nav.push({ name: "order", id: item.id })}
              accessibilityLabel={`${t.orders.order(item.number)}, ${t.orders.status[item.status]}, ${formatPrice(item.total_cents, lang)}`}
              style={styles.card}
            >
              <View style={styles.cardTop}>
                <T variant="bodyStrong" style={styles.number}>
                  {item.number}
                </T>
                <StatusPill status={item.status} />
              </View>
              <View style={styles.cardBottom}>
                <View style={styles.flex}>
                  <T variant="small" color={colors.muted} numberOfLines={1}>
                    {`${shortStoreName(item.store_name)} · ${formatDay(item.created_at, lang)}`}
                  </T>
                </View>
                <T variant="bodyStrong">
                  {formatPrice(item.total_cents, lang)}
                </T>
                <Icon name="chevronRight" size={18} color={colors.subtle} />
              </View>
            </PressableCard>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1, backgroundColor: colors.bg },
  list: { paddingHorizontal: gutter, gap: space.md, flexGrow: 1 },
  card: { padding: space.lg, gap: space.md },
  cardTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.md,
  },
  number: { fontVariant: ["tabular-nums"] },
  cardBottom: { flexDirection: "row", alignItems: "center", gap: space.sm },
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
  pillText: { letterSpacing: 0.2 },
  more: { paddingVertical: space.xl },
});
