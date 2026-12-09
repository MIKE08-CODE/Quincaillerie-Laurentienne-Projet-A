/** Structure des écrans : en-tête, barre d'onglets flottante, message éphémère, cartes produit. */
import { type ReactNode, useEffect, useRef, useState } from "react";
import {
  Animated,
  Image,
  Pressable,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { MAX_ITEM_QUANTITY } from "../api/commerce";
import { useKeyboardVisible } from "../hooks/useKeyboard";
import { useApp } from "../state/AppContext";
import { type Tab, useNav } from "../state/Navigation";
import { colors, gutter, radius, shadow, space, touch } from "../theme/tokens";
import { Icon, type IconName } from "./Icon";
import { IconButton, T } from "./ui";

/** Hauteur réservée sous le contenu pour la barre d'onglets flottante. */
export const TAB_BAR_SPACE = 96;

export function useBottomSpace(withTabs = true): number {
  const insets = useSafeAreaInsets();
  return (withTabs ? TAB_BAR_SPACE : space.xxl) + insets.bottom;
}

/** En-tête d'écran secondaire : retour, titre, sous-titre et action facultative. */
export function Header({
  title,
  subtitle,
  onBack,
  action,
}: {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  action?: ReactNode;
}) {
  const { t } = useApp();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.header, { paddingTop: insets.top + space.md }]}>
      {onBack && (
        <View style={styles.headerBack}>
          <IconButton
            icon="chevronLeft"
            label={t.common.back}
            onPress={onBack}
          />
        </View>
      )}
      <View style={styles.headerText}>
        <T variant="title" accessibilityRole="header" numberOfLines={2}>
          {title}
        </T>
        {subtitle ? (
          <T variant="small" color={colors.muted}>
            {subtitle}
          </T>
        ) : null}
      </View>
      {action}
    </View>
  );
}

export function SectionTitle({
  title,
  action,
}: {
  title: string;
  action?: { label: string; onPress: () => void };
}) {
  return (
    <View style={styles.section}>
      <T variant="heading" accessibilityRole="header">
        {title}
      </T>
      {action && (
        <Pressable
          accessibilityRole="link"
          onPress={action.onPress}
          hitSlop={12}
        >
          <T variant="label" color={colors.green900}>
            {action.label}
          </T>
        </Pressable>
      )}
    </View>
  );
}

// Barre d'onglets -------------------------------------------------------------
const TABS: { key: Tab; icon: IconName }[] = [
  { key: "home", icon: "home" },
  { key: "cart", icon: "cart" },
  { key: "orders", icon: "receipt" },
  { key: "advisor", icon: "chat" },
];

export function TabBar() {
  const { t, cartCount } = useApp();
  const { tab, switchTab } = useNav();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardVisible();
  if (keyboard) return null;
  return (
    <View
      style={[styles.tabBar, { bottom: Math.max(insets.bottom, space.md) }]}
      accessibilityRole="tablist"
    >
      {TABS.map(({ key, icon }) => {
        const active = key === tab;
        const color = active ? colors.green900 : colors.ink2;
        const label = t.tabs[key];
        const badge = key === "cart" && cartCount > 0 ? cartCount : 0;
        return (
          <Pressable
            key={key}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={
              badge ? `${label}, ${t.cart.items(badge)}` : label
            }
            onPress={() => switchTab(key)}
            style={styles.tabItem}
          >
            <View>
              <Icon
                name={icon}
                size={23}
                color={color}
                strokeWidth={active ? 2.1 : 1.8}
              />
              {badge > 0 && (
                <View style={styles.badge}>
                  <T
                    variant="caption"
                    color={colors.onGreen}
                    style={styles.badgeText}
                  >
                    {badge > 99 ? "99+" : String(badge)}
                  </T>
                </View>
              )}
            </View>
            <T
              variant="caption"
              color={color}
              style={active ? styles.tabActive : styles.tabLabel}
            >
              {label}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Message éphémère au-dessus de la barre d'onglets (« Ajouté au panier »). */
export function ToastHost({ withTabs }: { withTabs: boolean }) {
  const { t, toast } = useApp();
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const opacity = useRef(new Animated.Value(0)).current;
  const [shown, setShown] = useState(toast);

  useEffect(() => {
    if (toast) setShown(toast);
    Animated.timing(opacity, {
      toValue: toast ? 1 : 0,
      duration: 180,
      useNativeDriver: true,
    }).start();
  }, [toast, opacity]);

  if (!shown) return null;
  const danger = shown.tone === "danger";
  return (
    <Animated.View
      // Le message ne bloque pas l'écran, sauf son raccourci « Voir le panier ».
      pointerEvents={toast?.cartLink ? "box-none" : "none"}
      accessibilityLiveRegion="polite"
      style={[
        styles.toast,
        {
          opacity,
          bottom: (withTabs ? TAB_BAR_SPACE : space.xl) + insets.bottom,
          transform: [
            {
              translateY: opacity.interpolate({
                inputRange: [0, 1],
                outputRange: [8, 0],
              }),
            },
          ],
        },
      ]}
    >
      <Icon
        name={danger ? "alert" : "check"}
        size={18}
        color={danger ? "#F3B4AC" : colors.green300}
      />
      <T
        variant="label"
        color={colors.onGreen}
        style={styles.flex}
        numberOfLines={2}
      >
        {shown.text}
      </T>
      {shown.cartLink && nav.tab !== "cart" && (
        <Pressable
          accessibilityRole="button"
          onPress={() => nav.switchTab("cart")}
          hitSlop={10}
          style={({ pressed }) => [
            styles.toastAction,
            pressed && { opacity: 0.7 },
          ]}
        >
          <T
            variant="label"
            color={colors.green300}
            style={styles.toastActionText}
          >
            {t.cart.view}
          </T>
        </Pressable>
      )}
    </Animated.View>
  );
}

// Produits --------------------------------------------------------------------
/** Image produit avec repli sobre si l'URL est absente ou ne se charge pas. */
export function ProductImage({
  uri,
  style,
  iconSize = 28,
}: {
  uri: string | null | undefined;
  style?: StyleProp<ViewStyle>;
  iconSize?: number;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <View style={[styles.media, style]}>
      {uri && !failed ? (
        <Image
          source={{ uri }}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
          onError={() => setFailed(true)}
          accessibilityIgnoresInvertColors
        />
      ) : (
        <Icon
          name="box"
          size={iconSize}
          color={colors.subtle}
          strokeWidth={1.4}
        />
      )}
    </View>
  );
}

export function QuantityStepper({
  value,
  name,
  onChange,
  disabled,
}: {
  value: number;
  name: string;
  onChange: (value: number) => void;
  disabled?: boolean;
}) {
  const { t } = useApp();
  const step = (
    delta: number,
    label: string,
    icon: IconName,
    inactive: boolean,
  ) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: inactive }}
      disabled={inactive}
      onPress={() => onChange(value + delta)}
      hitSlop={4}
      style={({ pressed }) => [
        styles.step,
        pressed && styles.stepPressed,
        inactive && styles.stepOff,
      ]}
    >
      <Icon name={icon} size={18} color={colors.ink} />
    </Pressable>
  );
  return (
    <View style={styles.stepper} accessibilityLabel={t.cart.quantity(value)}>
      {step(-1, t.cart.decrease(name), "minus", !!disabled || value <= 1)}
      <T variant="bodyStrong" style={styles.stepValue}>
        {String(value)}
      </T>
      {step(
        1,
        t.cart.increase(name),
        "plus",
        !!disabled || value >= MAX_ITEM_QUANTITY,
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.xs,
    paddingHorizontal: gutter,
    paddingBottom: space.lg,
  },
  headerBack: { marginLeft: -space.md },
  headerText: { flex: 1, gap: 2 },
  section: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    marginBottom: space.md,
  },

  tabBar: {
    position: "absolute",
    left: space.lg,
    right: space.lg,
    height: 72,
    borderRadius: radius.xl,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    flexDirection: "row",
    ...shadow.floating,
  },
  tabItem: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    minHeight: touch,
  },
  tabLabel: { letterSpacing: 0.1 },
  tabActive: { letterSpacing: 0.1, fontFamily: "Geist_600SemiBold" },
  badge: {
    position: "absolute",
    top: -6,
    right: -11,
    minWidth: 19,
    height: 19,
    paddingHorizontal: 5,
    borderRadius: 10,
    backgroundColor: colors.green900,
    borderWidth: 2,
    borderColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: { fontSize: 10, lineHeight: 12, letterSpacing: 0 },

  toast: {
    position: "absolute",
    left: gutter,
    right: gutter,
    minHeight: 50,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.green950,
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    ...shadow.floating,
  },

  toastAction: { paddingVertical: 6, paddingLeft: space.sm },
  toastActionText: { fontFamily: "Geist_600SemiBold" },
  media: {
    backgroundColor: colors.media,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },

  stepper: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    backgroundColor: colors.surface,
  },
  step: {
    width: 44,
    height: 42,
    alignItems: "center",
    justifyContent: "center",
  },
  stepPressed: { backgroundColor: colors.surface2 },
  stepOff: { opacity: 0.35 },
  stepValue: { minWidth: 26, textAlign: "center" },
});
