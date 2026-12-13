/**
 * Code QR de cueillette (maquette 3, A-PCK-01). Une fois chargé, il est conservé dans le stockage
 * sécurisé : il s'affiche ensuite sans connexion, jusqu'à son expiration. La luminosité de l'écran
 * est poussée au maximum le temps de l'affichage, puis rétablie.
 */
import * as Brightness from "expo-brightness";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ApiError } from "../api/client";
import { commerce, shortStoreName } from "../api/commerce";
import { Icon, Logo } from "../components/Icon";
import { Button, IconButton, T } from "../components/ui";
import { formatDateTime } from "../i18n";
import { apiErrorText, type CachedPickup, useApp } from "../state/AppContext";
import { useNav } from "../state/Navigation";
import { colors, fonts, gutter, radius, space } from "../theme/tokens";

type State =
  | { status: "loading" }
  | { status: "ready"; pickup: CachedPickup }
  | { status: "error"; message: string };

function valid(
  pickup: CachedPickup | null,
  orderId: string,
): pickup is CachedPickup {
  return (
    !!pickup &&
    pickup.order_id === orderId &&
    Date.parse(pickup.expires_at) > Date.now()
  );
}

function useMaxBrightness() {
  useEffect(() => {
    let previous: number | null = null;
    let active = true;
    void (async () => {
      try {
        // Luminosité de la fenêtre de l'application seulement : aucune permission système requise.
        const current = await Brightness.getBrightnessAsync();
        if (!active) return;
        previous = current;
        await Brightness.setBrightnessAsync(1);
      } catch {
        // luminosité non réglable sur cet appareil : le code reste lisible
      }
    })();
    return () => {
      active = false;
      if (previous !== null)
        void Brightness.setBrightnessAsync(previous).catch(() => undefined);
    };
  }, []);
}

export function PickupScreen({ orderId }: { orderId: string }) {
  const { t, lang, user, pickupCache, savePickup } = useApp();
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const [state, setState] = useState<State>(() =>
    valid(pickupCache, orderId)
      ? { status: "ready", pickup: pickupCache }
      : { status: "loading" },
  );
  const [key, setKey] = useState(0);
  useMaxBrightness();

  useEffect(() => {
    if (!user) {
      // Session non vérifiable (hors ligne) : seul le code conservé sur l'appareil peut s'afficher.
      if (!valid(pickupCache, orderId))
        setState({ status: "error", message: t.pickup.unavailable });
      return;
    }
    let active = true;
    void (async () => {
      try {
        const [order, pickup] = await Promise.all([
          commerce.order(orderId),
          commerce.pickup(orderId),
        ]);
        const value: CachedPickup = {
          ...pickup,
          ownerId: user.id,
          number: order.number,
          storeName: shortStoreName(order.store_name),
          lastName: user.last_name,
          itemCount: order.items.reduce((sum, item) => sum + item.quantity, 0),
        };
        await savePickup(value);
        if (active) setState({ status: "ready", pickup: value });
      } catch (error) {
        if (!active) return;
        // Hors ligne : le code déjà chargé reste affiché.
        if (
          valid(pickupCache, orderId) &&
          error instanceof ApiError &&
          error.status === 0
        )
          return;
        const message =
          error instanceof ApiError && error.status === 0
            ? t.pickup.unavailable
            : error instanceof ApiError &&
                (error.status === 409 || error.status === 404)
              ? t.pickup.notReady
              : apiErrorText(t, error);
        setState({ status: "error", message });
      }
    })();
    return () => {
      active = false;
    };
  }, [orderId, user, key]);

  // Le code disparaît à son expiration, même si l'écran reste ouvert.
  useEffect(() => {
    if (state.status !== "ready") return;
    const remaining = Date.parse(state.pickup.expires_at) - Date.now();
    const timer = setTimeout(
      () => setState({ status: "error", message: t.pickup.expired }),
      Math.max(0, Math.min(remaining, 2_147_000_000)),
    );
    return () => clearTimeout(timer);
  }, [state, t]);

  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top + space.lg,
            paddingBottom: insets.bottom + space.xxl,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.top}>
          <IconButton
            icon="close"
            label={t.common.close}
            onPress={nav.close}
            tone="onGreen"
          />
          {state.status === "ready" && (
            <View style={styles.offline}>
              <Icon
                name="check"
                size={16}
                color={colors.onGreen}
                strokeWidth={2.4}
              />
              <T variant="label" color={colors.onGreen}>
                {t.pickup.offline}
              </T>
            </View>
          )}
        </View>

        <View style={styles.intro}>
          <Logo size={40} color={colors.onGreen} detail={colors.green900} />
          <T variant="body" color={colors.onGreenMuted}>
            {t.pickup.present}
          </T>
          {state.status === "ready" && (
            <T
              variant="display"
              color={colors.onGreen}
              accessibilityRole="header"
              style={styles.center}
            >
              {state.pickup.storeName}
            </T>
          )}
        </View>

        {state.status === "loading" && (
          <View style={styles.card}>
            <View style={[styles.qr, styles.qrGhost]} />
          </View>
        )}

        {state.status === "error" && (
          <View style={[styles.card, styles.errorCard]}>
            <Icon name="alert" size={28} color={colors.onGreen} />
            <T
              variant="body"
              color={colors.onGreen}
              style={styles.center}
              accessibilityRole="alert"
            >
              {state.message}
            </T>
            <Button
              label={t.common.retry}
              tone="light"
              icon="refresh"
              onPress={() => setKey((k) => k + 1)}
            />
          </View>
        )}

        {state.status === "ready" && (
          <View style={styles.card}>
            <View
              style={styles.qr}
              accessible
              accessibilityRole="image"
              accessibilityLabel={`${t.pickup.present}. ${t.orders.order(state.pickup.number)}`}
            >
              <QRCode
                value={state.pickup.qr_payload}
                size={216}
                quietZone={0}
                ecl="M"
              />
            </View>
            <T
              variant="title"
              color={colors.onGreen}
              style={styles.number}
              selectable
            >
              {state.pickup.number}
            </T>
            <T variant="body" color={colors.onGreenMuted} style={styles.center}>
              {t.pickup.summary(
                state.pickup.lastName.toLocaleUpperCase(
                  lang === "en" ? "en-CA" : "fr-CA",
                ),
                t.cart.items(state.pickup.itemCount),
              )}
            </T>
            <T variant="small" color={colors.onGreenMuted}>
              {t.pickup.expires(formatDateTime(state.pickup.expires_at, lang))}
            </T>
          </View>
        )}

        <View style={styles.notes}>
          <View style={styles.note}>
            <Icon name="sun" size={20} color={colors.onGreen} />
            <T variant="body" color={colors.onGreen} style={styles.flex}>
              {t.pickup.brightness}
            </T>
          </View>
          <View style={styles.note}>
            <Icon name="lock" size={20} color={colors.onGreen} />
            <T variant="body" color={colors.onGreen} style={styles.flex}>
              {t.pickup.once}
            </T>
          </View>
        </View>
        <T variant="small" color={colors.onGreenMuted} style={styles.center}>
          {t.pickup.manual}
        </T>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: "center" },
  screen: { flex: 1, backgroundColor: colors.green900 },
  content: { paddingHorizontal: gutter, gap: space.xxl },
  top: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  offline: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: space.md + 2,
    paddingVertical: space.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.onGreenSubtle,
    borderWidth: 1,
    borderColor: colors.onGreenBorder,
  },
  intro: { alignItems: "center", gap: space.sm },
  card: {
    alignItems: "center",
    gap: space.sm,
    paddingVertical: space.xxl + space.xs,
    paddingHorizontal: space.xl,
    borderRadius: radius.xl + 4,
    backgroundColor: "rgba(255,255,255,0.08)",
    borderWidth: 1,
    borderColor: colors.onGreenBorder,
  },
  errorCard: { gap: space.lg },
  qr: {
    padding: space.xl,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    marginBottom: space.md,
  },
  qrGhost: { width: 256, height: 256, opacity: 0.18 },
  number: { fontFamily: fonts.mono, letterSpacing: 1.5 },
  notes: { gap: space.lg },
  note: { flexDirection: "row", gap: space.md, alignItems: "flex-start" },
});
