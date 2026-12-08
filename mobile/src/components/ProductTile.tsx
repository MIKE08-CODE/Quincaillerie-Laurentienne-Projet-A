/**
 * Carte produit, alignée sur celle du site web : fond blanc, filet fin, image neutre, marque,
 * nom, prix et SKU. Un bouton sobre « Ajouter » met l'article au panier sans quitter la liste.
 */
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native";

import type { ProductSummary, StockStatus } from "../api/catalog";
import { formatPrice, localized } from "../i18n";
import { useApp } from "../state/AppContext";
import { colors, radius, space } from "../theme/tokens";
import { Icon } from "./Icon";
import { ProductImage } from "./layout";
import { StockDot, T } from "./ui";

export function ProductTile({
  product,
  onPress,
  stock,
  style,
}: {
  product: ProductSummary;
  onPress: () => void;
  stock?: StockStatus;
  style?: StyleProp<ViewStyle>;
}) {
  const { t, lang, addToCart } = useApp();
  const name = localized(product, "name", lang);
  const price = formatPrice(product.price_cents, lang);
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  async function add() {
    if (state === "busy") return;
    setState("busy");
    const ok = await addToCart(product);
    setState(ok ? "done" : "idle");
    if (ok) timer.current = setTimeout(() => setState("idle"), 1600);
  }

  const done = state === "done";
  return (
    <View style={[styles.card, style]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${name}, ${price}${stock ? `, ${t.stock[stock]}` : ""}`}
        onPress={onPress}
        style={({ pressed }) => pressed && styles.pressed}
      >
        <ProductImage
          uri={product.main_image_url}
          style={styles.image}
          iconSize={28}
        />
        {stock && (
          <View style={styles.stock}>
            <StockDot status={stock} size={7} />
            <T variant="caption" color={colors.ink2} style={styles.stockText}>
              {t.stock[stock]}
            </T>
          </View>
        )}
        <View
          style={styles.body}
          accessible={false}
          importantForAccessibility="no-hide-descendants"
        >
          {product.brand ? (
            <T
              variant="caption"
              color={colors.muted}
              numberOfLines={1}
              style={styles.brand}
            >
              {product.brand}
            </T>
          ) : null}
          <T variant="label" numberOfLines={2} style={styles.name}>
            {name}
          </T>
          <T variant="bodyStrong" color={colors.green900} style={styles.price}>
            {price}
          </T>
          <T variant="caption" color={colors.subtle} numberOfLines={1}>
            {`${t.product.sku} ${product.sku}`}
          </T>
        </View>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${t.product.add} : ${name}`}
        accessibilityState={{ busy: state === "busy" }}
        onPress={() => void add()}
        style={({ pressed }) => [
          styles.add,
          done && styles.addDone,
          pressed && styles.addPressed,
        ]}
      >
        {state === "busy" ? (
          <ActivityIndicator size="small" color={colors.green900} />
        ) : (
          <>
            <Icon
              name={done ? "check" : "plus"}
              size={17}
              color={done ? colors.ok : colors.green900}
              strokeWidth={2.3}
            />
            <T
              variant="label"
              color={done ? colors.ok : colors.green900}
              style={styles.addText}
            >
              {done ? t.product.addedShort : t.product.addShort}
            </T>
          </>
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.lg,
    overflow: "hidden",
  },
  pressed: { opacity: 0.86 },
  image: { width: "100%", aspectRatio: 4 / 3 },
  stock: {
    position: "absolute",
    top: space.sm,
    left: space.sm,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: space.sm,
    paddingVertical: 3,
    borderRadius: radius.pill,
    backgroundColor: "rgba(255,255,255,0.94)",
  },
  stockText: { fontSize: 11, lineHeight: 14 },
  body: {
    paddingHorizontal: space.md,
    paddingTop: space.md - 2,
    paddingBottom: space.sm,
    gap: 2,
  },
  brand: { textTransform: "uppercase", letterSpacing: 0.4 },
  name: { minHeight: 38, fontSize: 13.5, lineHeight: 19 },
  price: { fontSize: 15, marginTop: 2 },
  add: {
    marginHorizontal: space.md,
    marginBottom: space.md,
    minHeight: 42,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  addDone: { borderColor: colors.okBg, backgroundColor: colors.okBg },
  addPressed: { backgroundColor: colors.surface2 },
  addText: { fontFamily: "Geist_600SemiBold" },
});
