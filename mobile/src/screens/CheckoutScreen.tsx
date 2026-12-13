/**
 * Paiement (A-ORD-03) : l'API réserve le stock et calcule les taxes, puis la feuille de paiement
 * Stripe (mode test uniquement) encaisse. La même clé d'idempotence est réutilisée tant que le
 * panier ne change pas : un double appui ou un retour arrière ne crée jamais deux commandes.
 */
import { initStripe, useStripe } from "@stripe/stripe-react-native";
import { randomUUID } from "expo-crypto";
import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ApiError } from "../api/client";
import { type Checkout, commerce } from "../api/commerce";
import { Header } from "../components/layout";
import {
  Banner,
  Button,
  Card,
  Divider,
  ErrorState,
  Loading,
  T,
} from "../components/ui";
import { formatPrice, type Messages } from "../i18n";
import { apiErrorText, useApp } from "../state/AppContext";
import { useNav } from "../state/Navigation";
import { colors, gutter, space } from "../theme/tokens";

let attempt: { version: number; key: string } | null = null;

function attemptKey(version: number): string {
  if (!attempt || attempt.version !== version)
    attempt = { version, key: randomUUID() };
  return attempt.key;
}

function checkoutError(t: Messages, error: unknown): string {
  if (error instanceof ApiError) {
    switch (error.code) {
      case "email_not_verified":
        return t.checkout.verifyEmail;
      case "insufficient_stock":
        return t.checkout.stockError;
      case "store_required":
        return t.checkout.storeRequired;
      case "previous_payment_in_progress":
      case "checkout_already_pending":
        return t.checkout.pending;
      case "payments_unavailable":
      case "payment_unavailable":
        return t.checkout.paymentsOff;
      case "empty_cart":
        return t.cart.empty;
    }
  }
  return apiErrorText(t, error);
}

export function CheckoutScreen() {
  const { t, lang, storeLabel, cartVersion, refreshCart, notify } = useApp();
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const { initPaymentSheet, presentPaymentSheet } = useStripe();
  const [state, setState] = useState<
    | { status: "loading" }
    | { status: "error"; message: string }
    | { status: "ready"; checkout: Checkout }
  >({ status: "loading" });
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [key, setKey] = useState(0);

  useEffect(() => {
    let active = true;
    setState({ status: "loading" });
    commerce.checkout(attemptKey(cartVersion)).then(
      (checkout) => active && setState({ status: "ready", checkout }),
      (error: unknown) => {
        if (error instanceof ApiError && error.code === "checkout_closed")
          attempt = null;
        if (active)
          setState({ status: "error", message: checkoutError(t, error) });
      },
    );
    return () => {
      active = false;
    };
  }, [cartVersion, key]);

  async function pay(checkout: Checkout) {
    setPayError(null);
    if (!checkout.publishable_key.startsWith("pk_test_")) {
      setPayError(t.checkout.paymentsOff);
      return;
    }
    setPaying(true);
    try {
      await initStripe({ publishableKey: checkout.publishable_key });
      const prepared = await initPaymentSheet({
        merchantDisplayName: "Quincaillerie Laurentienne",
        paymentIntentClientSecret: checkout.client_secret,
        allowsDelayedPaymentMethods: false,
        defaultBillingDetails: { address: { country: "CA" } },
      });
      if (prepared.error) throw prepared.error;
      const result = await presentPaymentSheet();
      if (result.error?.code === "Canceled") return;
      if (result.error) throw result.error;
      attempt = null;
      await refreshCart();
      notify(t.checkout.success);
      nav.reset("orders", [{ name: "order", id: checkout.order_id }]);
    } catch {
      setPayError(t.checkout.paymentFailed);
    } finally {
      setPaying(false);
    }
  }

  return (
    <View style={styles.screen}>
      <Header
        title={t.checkout.title}
        subtitle={`${t.cart.pickupAt} ${storeLabel}`}
        onBack={nav.close}
      />
      {state.status === "loading" && <Loading label={t.checkout.preparing} />}
      {state.status === "error" && (
        <ErrorState
          message={state.message}
          onRetry={() => setKey((k) => k + 1)}
        />
      )}
      {state.status === "ready" && (
        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingBottom: insets.bottom + space.xxl },
          ]}
        >
          <Card padded={false}>
            <T variant="bodyStrong" style={styles.cardTitle}>
              {t.checkout.summary}
            </T>
            <Row
              label={t.cart.subtotal}
              value={formatPrice(state.checkout.subtotal_cents, lang)}
            />
            {state.checkout.discount_cents > 0 && (
              <Row
                label={t.checkout.discount}
                value={`− ${formatPrice(state.checkout.discount_cents, lang)}`}
              />
            )}
            <Row
              label={t.checkout.gst}
              value={formatPrice(state.checkout.gst_cents, lang)}
            />
            <Row
              label={t.checkout.qst}
              value={formatPrice(state.checkout.qst_cents, lang)}
            />
            <Divider />
            <View style={styles.totalRow}>
              <T variant="bodyStrong">{t.checkout.total}</T>
              <T variant="title">
                {formatPrice(state.checkout.total_cents, lang)}
              </T>
            </View>
          </Card>

          <Banner tone="info">{t.checkout.reserved}</Banner>
          {payError && <Banner tone="danger">{payError}</Banner>}

          <Button
            label={t.checkout.pay(
              formatPrice(state.checkout.total_cents, lang),
            )}
            icon="lock"
            loading={paying}
            onPress={() => void pay(state.checkout)}
          />
          <T variant="small" color={colors.muted} style={styles.center}>
            {t.checkout.testMode}
          </T>
        </ScrollView>
      )}
    </View>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <T variant="body" color={colors.ink2}>
        {label}
      </T>
      <T variant="body">{value}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: gutter, gap: space.lg },
  center: { textAlign: "center" },
  cardTitle: {
    paddingHorizontal: space.lg,
    paddingTop: space.lg,
    paddingBottom: space.sm,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  totalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
    padding: space.lg,
  },
});
