/** Panier (A-ORD-01/02) : magasin de cueillette, quantités, sous-total et passage au paiement. */
import { Pressable, ScrollView, StyleSheet, View } from "react-native";

import { Icon } from "../components/Icon";
import {
  Header,
  ProductImage,
  QuantityStepper,
  useBottomSpace,
} from "../components/layout";
import {
  Banner,
  Button,
  Card,
  Divider,
  EmptyState,
  ErrorState,
  Loading,
  T,
} from "../components/ui";
import { formatPrice, localized } from "../i18n";
import { apiErrorText, type CartLine, useApp } from "../state/AppContext";
import { useNav } from "../state/Navigation";
import { colors, gutter, radius, space } from "../theme/tokens";

export function CartScreen() {
  const app = useApp();
  const {
    t,
    lang,
    user,
    cartLines,
    cartCount,
    subtotalCents,
    hasUnavailable,
    storeId,
    storeLabel,
  } = app;
  const nav = useNav();
  const bottom = useBottomSpace();

  if (user && app.cartLoading && cartLines.length === 0) {
    return (
      <View style={styles.screen}>
        <Header title={t.cart.title} />
        <Loading />
      </View>
    );
  }

  if (user && app.cartError && cartLines.length === 0) {
    return (
      <View style={styles.screen}>
        <Header title={t.cart.title} />
        <ErrorState
          message={apiErrorText(t, app.cartError)}
          onRetry={() => void app.refreshCart()}
        />
      </View>
    );
  }

  if (cartLines.length === 0) {
    return (
      <View style={styles.screen}>
        <Header title={t.cart.title} />
        <EmptyState
          icon="cart"
          title={t.cart.empty}
          text={t.cart.emptyHint}
          action={{
            label: t.cart.browse,
            onPress: () =>
              nav.reset("home", [{ name: "catalog", categoryId: null }]),
          }}
        />
      </View>
    );
  }

  const canPay = !!storeId && !hasUnavailable;

  return (
    <View style={styles.screen}>
      <Header title={t.cart.title} subtitle={t.cart.items(cartCount)} />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: bottom }]}
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            storeId
              ? `${t.cart.pickupAt} ${storeLabel}. ${t.cart.change}`
              : t.cart.chooseStore
          }
          onPress={() => nav.open({ name: "stores" })}
          style={({ pressed }) => [
            styles.store,
            !storeId && styles.storeMissing,
            pressed && styles.pressed,
          ]}
        >
          <View style={styles.storeIcon}>
            <Icon name="pin" size={20} color={colors.green900} />
          </View>
          <View style={styles.flex}>
            {storeId ? (
              <>
                <T variant="small" color={colors.muted}>
                  {t.cart.pickupAt}
                </T>
                <T variant="bodyStrong">{storeLabel}</T>
              </>
            ) : (
              <T variant="bodyStrong" color={colors.green900}>
                {t.cart.chooseStore}
              </T>
            )}
          </View>
          <T variant="label" color={colors.green900}>
            {storeId ? t.cart.change : ""}
          </T>
          <Icon name="chevronRight" size={18} color={colors.green900} />
        </Pressable>

        <Card padded={false}>
          {cartLines.map((line, i) => (
            <View key={line.key}>
              {i > 0 && <Divider inset={space.lg} />}
              <Line line={line} />
            </View>
          ))}
        </Card>

        {hasUnavailable && (
          <Banner tone="warning">{t.cart.hasUnavailable}</Banner>
        )}

        <Card>
          <View style={styles.total}>
            <T variant="body" color={colors.ink2}>
              {t.cart.subtotal}
            </T>
            <T variant="price">{formatPrice(subtotalCents, lang)}</T>
          </View>
          <T variant="small" color={colors.muted}>
            {t.cart.taxesNote}
          </T>
        </Card>

        {user ? (
          <Button
            label={t.cart.checkout}
            icon="lock"
            disabled={!canPay}
            onPress={() => nav.open({ name: "checkout" })}
          />
        ) : (
          <View style={styles.guest}>
            <Button
              label={t.cart.signInToCheckout}
              onPress={() =>
                nav.open({ name: "auth", mode: "signIn", reason: "checkout" })
              }
            />
            <T variant="small" color={colors.muted} style={styles.center}>
              {t.cart.guestNote}
            </T>
          </View>
        )}
        {user && !storeId && (
          <T variant="small" color={colors.muted} style={styles.center}>
            {t.checkout.storeRequired}
          </T>
        )}
      </ScrollView>
    </View>
  );
}

function Line({ line }: { line: CartLine }) {
  const { t, lang, setQuantity, removeLine } = useApp();
  const name = localized(line, "name", lang);
  return (
    <View style={styles.line}>
      <ProductImage uri={line.imageUrl} style={styles.thumb} iconSize={22} />
      <View style={styles.lineBody}>
        <T variant="label" numberOfLines={2}>
          {name}
        </T>
        <T variant="small" color={colors.muted}>
          {formatPrice(line.unitPriceCents, lang)}
        </T>
        {!line.available && (
          <T variant="small" color={colors.danger}>
            {t.cart.unavailable}
          </T>
        )}
        <View style={styles.lineActions}>
          <QuantityStepper
            value={line.quantity}
            name={name}
            onChange={(q) => void setQuantity(line, q)}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.cart.remove(name)}
            onPress={() => void removeLine(line)}
            hitSlop={8}
            style={({ pressed }) => [styles.remove, pressed && styles.pressed]}
          >
            <Icon name="trash" size={19} color={colors.muted} />
          </Pressable>
        </View>
      </View>
      <T variant="bodyStrong" style={styles.lineTotal}>
        {formatPrice(line.lineTotalCents, lang)}
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: "center" },
  pressed: { opacity: 0.7 },
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: gutter, gap: space.lg },
  store: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    padding: space.md,
    paddingRight: space.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  storeMissing: {
    borderColor: colors.green500,
    borderStyle: "dashed",
    backgroundColor: colors.green50,
  },
  storeIcon: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.green50,
    alignItems: "center",
    justifyContent: "center",
  },
  line: { flexDirection: "row", gap: space.md, padding: space.lg },
  thumb: { width: 64, height: 64, borderRadius: radius.md },
  lineBody: { flex: 1, gap: 3 },
  lineActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    marginTop: space.sm,
  },
  remove: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  lineTotal: { minWidth: 72, textAlign: "right" },
  total: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
    marginBottom: 2,
  },
  guest: { gap: space.md },
});
