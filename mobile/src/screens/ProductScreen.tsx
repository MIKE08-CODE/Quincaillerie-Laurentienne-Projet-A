/**
 * Fiche produit (A-CAT-02) : grande image, disponibilité par magasin, description et
 * caractéristiques ; le prix et « Ajouter au panier » restent fixés en bas de l'écran.
 */
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { catalogApi, type ProductDetail } from "../api/catalog";
import { shortStoreName } from "../api/commerce";
import { Icon } from "../components/Icon";
import { ProductImage } from "../components/layout";
import {
  Button,
  Card,
  Divider,
  ErrorState,
  Loading,
  StockDot,
  T,
} from "../components/ui";
import { ProductReviews } from "../components/ProductReviews";
import { useAsync } from "../hooks/useAsync";
import { formatPrice, type Language, localized, type Messages } from "../i18n";
import { apiErrorText, useApp } from "../state/AppContext";
import { useNav } from "../state/Navigation";
import { colors, gutter, radius, shadow, space } from "../theme/tokens";

const UNITS: Record<string, string> = {
  ml: "mL",
  l: "L",
  v: "V",
  w: "W",
  a: "A",
  mm: "mm",
  cm: "cm",
  m: "m",
  kg: "kg",
  g: "g",
  po: "po",
  pi: "pi",
  rpm: "tr/min",
};

/** `volume_ml` → « Volume (mL) ». */
function specLabel(key: string): string {
  const parts = key.split("_");
  const last = parts[parts.length - 1]?.toLowerCase() ?? "";
  const unit = parts.length > 1 ? UNITS[last] : undefined;
  const words = (unit ? parts.slice(0, -1) : parts).join(" ");
  const label = words.charAt(0).toUpperCase() + words.slice(1);
  return unit ? `${label} (${unit})` : label;
}

function specValue(value: unknown, t: Messages, lang: Language): string {
  if (typeof value === "boolean") return value ? t.common.yes : t.common.no;
  if (typeof value === "number")
    return value.toLocaleString(lang === "en" ? "en-CA" : "fr-CA");
  if (Array.isArray(value)) return value.map(String).join(", ");
  return String(value);
}

export function ProductScreen({ id }: { id: string }) {
  const { t } = useApp();
  const product = useAsync(() => catalogApi.product(id), [id]);

  return (
    <View style={styles.screen}>
      {product.status === "success" ? (
        <ProductBody product={product.data} />
      ) : (
        <View style={styles.pending}>
          {product.status === "loading" ? (
            <Loading />
          ) : (
            <ErrorState
              message={apiErrorText(t, product.error, t.product.loadError)}
              onRetry={product.reload}
            />
          )}
        </View>
      )}
      <FloatingBack />
    </View>
  );
}

/** Retour flottant au-dessus de l'image : toujours au même endroit, toujours lisible. */
function FloatingBack() {
  const { t } = useApp();
  const nav = useNav();
  const insets = useSafeAreaInsets();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t.common.back}
      onPress={nav.back}
      hitSlop={8}
      style={({ pressed }) => [
        styles.back,
        { top: insets.top + space.sm },
        pressed && styles.backPressed,
      ]}
    >
      <Icon name="chevronLeft" size={22} color={colors.ink} strokeWidth={2.2} />
    </Pressable>
  );
}

function ProductBody({ product }: { product: ProductDetail }) {
  const { t, lang, storeId, addToCart } = useApp();
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const [adding, setAdding] = useState(false);

  const name = localized(product, "name", lang);
  const description = localized(product, "description", lang);
  const image = product.images[0]?.url ?? product.main_image_url;
  const mine = product.availability.find((a) => a.store_id === storeId);
  const specs = Object.entries(product.specs ?? {});
  const unavailableHere = mine?.status === "out_of_stock";
  const barHeight = BAR + Math.max(insets.bottom, space.md);

  async function add() {
    setAdding(true);
    await addToCart(product);
    setAdding(false);
  }

  return (
    <View style={styles.flex}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: barHeight + space.xxl }}
        showsVerticalScrollIndicator={false}
      >
        <ProductImage
          uri={image}
          style={[styles.image, { paddingTop: insets.top }]}
          iconSize={56}
        />

        <View style={styles.sheet}>
          <View style={styles.titleBlock}>
            {product.brand ? (
              <T variant="caption" color={colors.muted} style={styles.upper}>
                {product.brand}
              </T>
            ) : null}
            <T variant="title" accessibilityRole="header">
              {name}
            </T>
            <T variant="small" color={colors.subtle}>
              {`${t.product.sku} ${product.sku}`}
            </T>
          </View>

          {mine ? (
            <View style={styles.here}>
              <StockDot status={mine.status} size={10} />
              <T variant="label" color={colors.ink2} style={styles.flex}>
                {`${t.stock[mine.status]} ${t.stock.atStore(shortStoreName(mine.store_name))}`}
              </T>
            </View>
          ) : null}

          <View style={styles.section}>
            <T variant="heading" accessibilityRole="header">
              {t.product.availability}
            </T>
            <Card padded={false}>
              {product.availability.map((a, i) => {
                const selected = a.store_id === storeId;
                return (
                  <View key={a.store_id}>
                    {i > 0 && <Divider inset={space.lg} />}
                    <View style={styles.storeRow}>
                      <View style={styles.flex}>
                        <T variant={selected ? "bodyStrong" : "body"}>
                          {shortStoreName(a.store_name)}
                        </T>
                        {selected && (
                          <T variant="caption" color={colors.green800}>
                            {t.product.yourStore}
                          </T>
                        )}
                      </View>
                      <StockDot status={a.status} />
                      <T variant="small" color={colors.ink2}>
                        {t.stock[a.status]}
                      </T>
                    </View>
                  </View>
                );
              })}
              {!storeId && (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => nav.open({ name: "stores" })}
                  style={({ pressed }) => [
                    styles.choose,
                    pressed && styles.pressed,
                  ]}
                >
                  <Icon name="pin" size={18} color={colors.green900} />
                  <T
                    variant="label"
                    color={colors.green900}
                    style={styles.flex}
                  >
                    {t.home.chooseStore}
                  </T>
                  <Icon name="chevronRight" size={18} color={colors.green900} />
                </Pressable>
              )}
            </Card>
          </View>

          {description ? (
            <View style={styles.section}>
              <T variant="heading" accessibilityRole="header">
                {t.product.description}
              </T>
              <T variant="body" color={colors.ink2}>
                {description}
              </T>
            </View>
          ) : null}

          {specs.length > 0 && (
            <View style={styles.section}>
              <T variant="heading" accessibilityRole="header">
                {t.product.specs}
              </T>
              <Card padded={false}>
                {specs.map(([key, value], i) => (
                  <View key={key}>
                    {i > 0 && <Divider />}
                    <View style={styles.spec}>
                      <T
                        variant="small"
                        color={colors.muted}
                        style={styles.flex}
                      >
                        {specLabel(key)}
                      </T>
                      <T variant="label" style={styles.specValue}>
                        {specValue(value, t, lang)}
                      </T>
                    </View>
                  </View>
                ))}
              </Card>
            </View>
          )}
          <ProductReviews productId={product.id} />
        </View>
      </ScrollView>

      {/* Barre d'achat fixe : le prix et l'action restent sous le pouce, quel que soit le défilement. */}
      <View
        style={[
          styles.bar,
          { paddingBottom: Math.max(insets.bottom, space.md) },
        ]}
      >
        <View style={styles.barPrice}>
          <T variant="caption" color={colors.muted}>
            {t.product.price}
          </T>
          <T variant="heading" numberOfLines={1}>
            {formatPrice(product.price_cents, lang)}
          </T>
        </View>
        <Button
          label={unavailableHere ? t.stock.out_of_stock : t.product.add}
          icon={unavailableHere ? undefined : "cart"}
          onPress={() => void add()}
          loading={adding}
          disabled={unavailableHere}
          accessibilityLabel={`${t.product.add} : ${name}`}
          style={styles.barButton}
        />
      </View>
    </View>
  );
}

const BAR = 76;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1, backgroundColor: colors.bg },
  pending: { flex: 1, justifyContent: "center" },
  back: {
    position: "absolute",
    left: gutter - space.xs,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(255,255,255,0.94)",
    alignItems: "center",
    justifyContent: "center",
    ...shadow.card,
  },
  backPressed: { backgroundColor: colors.surface2 },
  image: { width: "100%", aspectRatio: 0.98 },
  sheet: {
    marginTop: -radius.xl - 6,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    backgroundColor: colors.bg,
    paddingHorizontal: gutter,
    paddingTop: space.xl,
    gap: space.xl,
  },
  titleBlock: { gap: space.xs },
  upper: { textTransform: "uppercase" },
  here: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    alignSelf: "flex-start",
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    marginTop: -space.sm,
  },
  bar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: space.lg,
    paddingHorizontal: gutter,
    paddingTop: space.md,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    ...shadow.floating,
  },
  barPrice: { flexShrink: 1 },
  barButton: { flex: 1 },
  storeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    minHeight: 52,
  },
  choose: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    padding: space.lg,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  pressed: { opacity: 0.7 },
  section: { gap: space.md },
  spec: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    paddingHorizontal: space.lg,
    minHeight: 48,
  },
  specValue: { textAlign: "right", flexShrink: 1 },
});
