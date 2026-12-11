/** Détail d'une commande (maquette 2) : statut, étapes horodatées, articles et montants. */
import { useEffect } from "react";
import {
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";

import {
  commerce,
  type Order,
  type OrderStatus,
  shortStoreName,
} from "../api/commerce";
import { Header, ProductImage, useBottomSpace } from "../components/layout";
import {
  Button,
  Card,
  Divider,
  ErrorState,
  Eyebrow,
  Loading,
  T,
} from "../components/ui";
import { useAsync } from "../hooks/useAsync";
import { formatDateTime, formatPrice } from "../i18n";
import { apiErrorText, useApp } from "../state/AppContext";
import { useNav } from "../state/Navigation";
import { colors, gutter, radius, space } from "../theme/tokens";

/** Parcours normal d'une commande payée, dans l'ordre (A-ORD-07). */
const STEPS: OrderStatus[] = [
  "paid",
  "preparing",
  "ready_for_pickup",
  "picked_up",
];
/** Statuts qui évoluent encore : la fiche se met à jour d'elle-même. */
const LIVE: OrderStatus[] = ["pending_payment", "paid", "preparing"];
const REFRESH_MS = 30_000;

export function OrderScreen({ id }: { id: string }) {
  const { t } = useApp();
  const nav = useNav();
  const order = useAsync(() => commerce.order(id), [id]);

  const live = order.data && LIVE.includes(order.data.status);
  useEffect(() => {
    if (!live) return;
    const timer = setInterval(order.reload, REFRESH_MS);
    return () => clearInterval(timer);
  }, [live, order.reload]);

  if (order.status === "success")
    return <OrderBody order={order.data} onRefresh={order.reload} />;
  return (
    <View style={styles.screen}>
      <Header title={t.orders.title} onBack={nav.back} />
      {order.status === "loading" ? (
        <Loading />
      ) : (
        <ErrorState
          message={apiErrorText(t, order.error, t.orders.loadError)}
          onRetry={order.reload}
        />
      )}
    </View>
  );
}

function OrderBody({
  order,
  onRefresh,
}: {
  order: Order;
  onRefresh: () => void;
}) {
  const { t, lang } = useApp();
  const nav = useNav();
  const bottom = useBottomSpace();
  const count = order.items.reduce((sum, item) => sum + item.quantity, 0);
  const store = shortStoreName(order.store_name);
  const ready = order.status === "ready_for_pickup";
  const muted = ["cancelled", "refunded", "expired"].includes(order.status);

  const reached = new Map(order.history.map((h) => [h.status, h.at]));
  const currentIndex = STEPS.indexOf(order.status);
  const steps = muted ? order.history.map((h) => h.status) : STEPS;

  return (
    <View style={styles.screen}>
      <Header
        title={t.orders.order(order.number)}
        subtitle={`${t.cart.items(count)} · ${formatPrice(order.total_cents, lang)}`}
        onBack={nav.back}
      />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: bottom }]}
        refreshControl={
          <RefreshControl
            refreshing={false}
            onRefresh={onRefresh}
            tintColor={colors.green900}
            colors={[colors.green900]}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.status, muted && styles.statusMuted]}>
          <Eyebrow color={colors.onGreenMuted}>
            {t.orders.statusEyebrow}
          </Eyebrow>
          <T variant="title" color={colors.onGreen} accessibilityRole="header">
            {t.orders.status[order.status]}
          </T>
          <T variant="small" color={colors.onGreenMuted}>
            {`${store} · ${t.orders.counter}`}
          </T>
          {order.status === "paid" && (
            <Button
              label={t.orders.cancel}
              tone="light"
              onPress={() =>
                Alert.alert(t.orders.cancelTitle, t.orders.cancelBody, [
                  { text: t.common.no, style: "cancel" },
                  {
                    text: t.common.yes,
                    style: "destructive",
                    onPress: () =>
                      void commerce
                        .cancel(order.id)
                        .then(onRefresh, (reason: unknown) =>
                          Alert.alert(apiErrorText(t, reason)),
                        ),
                  },
                ])
              }
              style={styles.qrButton}
            />
          )}
          {ready && (
            <Button
              label={t.orders.showQr}
              icon="qr"
              tone="light"
              onPress={() => nav.open({ name: "pickup", orderId: order.id })}
              style={styles.qrButton}
            />
          )}
        </View>

        <Card style={styles.timeline}>
          {steps.map((step, i) => {
            const at = reached.get(step);
            const index = STEPS.indexOf(step);
            const done = muted ? true : index <= currentIndex && !!at;
            const current = !muted && index === currentIndex;
            const last = i === steps.length - 1;
            const nextDone =
              !muted &&
              STEPS.indexOf(steps[i + 1] as OrderStatus) <= currentIndex;
            return (
              <View key={`${step}-${i}`} style={styles.step}>
                <View style={styles.rail}>
                  <View
                    style={[
                      styles.dot,
                      done && styles.dotDone,
                      current && styles.dotCurrent,
                    ]}
                  />
                  {!last && (
                    <View
                      style={[
                        styles.line,
                        (muted || nextDone) && styles.lineDone,
                      ]}
                    />
                  )}
                </View>
                <View style={[styles.stepText, !last && styles.stepGap]}>
                  <T
                    variant={done ? "bodyStrong" : "body"}
                    color={done ? colors.ink : colors.muted}
                  >
                    {t.orders.status[step]}
                  </T>
                  <T variant="small" color={colors.muted}>
                    {at
                      ? formatDateTime(at, lang)
                      : step === "picked_up"
                        ? t.orders.pickedUpHint
                        : " "}
                  </T>
                </View>
              </View>
            );
          })}
        </Card>

        <Card padded={false}>
          {order.items.map((item, i) => (
            <View key={`${item.product_id}-${i}`}>
              {i > 0 && <Divider inset={space.lg} />}
              <View style={styles.item}>
                <ProductImage uri={null} style={styles.thumb} iconSize={20} />
                <View style={styles.flex}>
                  <T variant="label" numberOfLines={2}>
                    {item.name}
                  </T>
                  <T variant="small" color={colors.muted}>
                    {t.orders.quantity(item.quantity)}
                  </T>
                </View>
                <T variant="bodyStrong">
                  {formatPrice(item.line_total_cents, lang)}
                </T>
              </View>
            </View>
          ))}
        </Card>

        <Card>
          <Amount label={t.cart.subtotal} cents={order.subtotal_cents} />
          {order.discount_cents > 0 && (
            <Amount label={t.checkout.discount} cents={-order.discount_cents} />
          )}
          <Amount label={t.checkout.gst} cents={order.gst_cents} />
          <Amount label={t.checkout.qst} cents={order.qst_cents} />
          <View style={styles.amountTotal}>
            <T variant="bodyStrong">{t.checkout.total}</T>
            <T variant="bodyStrong">{formatPrice(order.total_cents, lang)}</T>
          </View>
        </Card>
      </ScrollView>
    </View>
  );
}

function Amount({ label, cents }: { label: string; cents: number }) {
  const { lang } = useApp();
  return (
    <View style={styles.amount}>
      <T variant="small" color={colors.ink2}>
        {label}
      </T>
      <T variant="small" color={colors.ink2}>
        {cents < 0
          ? `− ${formatPrice(-cents, lang)}`
          : formatPrice(cents, lang)}
      </T>
    </View>
  );
}

const DOT = 16;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: gutter, gap: space.md },
  status: {
    backgroundColor: colors.green900,
    borderRadius: radius.xl,
    padding: space.xl,
    gap: space.xs,
  },
  statusMuted: { backgroundColor: colors.ink2 },
  qrButton: { marginTop: space.lg },
  timeline: { paddingVertical: space.xl, paddingHorizontal: space.xl },
  step: { flexDirection: "row", gap: space.md },
  rail: { width: DOT, alignItems: "center" },
  dot: {
    width: DOT,
    height: DOT,
    borderRadius: DOT / 2,
    borderWidth: 1.5,
    borderColor: colors.lineStrong,
    backgroundColor: colors.surface,
    marginTop: 3,
  },
  dotDone: { backgroundColor: colors.green900, borderColor: colors.green900 },
  dotCurrent: {
    backgroundColor: colors.surface,
    borderColor: colors.green900,
    borderWidth: 4,
  },
  line: { flex: 1, width: 2, backgroundColor: colors.line, marginVertical: 2 },
  lineDone: { backgroundColor: colors.green900 },
  stepText: { flex: 1, gap: 1 },
  stepGap: { paddingBottom: space.lg },
  item: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    padding: space.lg,
  },
  thumb: { width: 52, height: 52, borderRadius: radius.md },
  amount: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 3,
  },
  amountTotal: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: space.sm,
    paddingTop: space.md,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
});
