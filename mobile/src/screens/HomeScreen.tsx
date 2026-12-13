/**
 * Accueil (maquette 1, revue pour l'expérience) : en une seconde, le client voit son magasin, la
 * recherche, les catégories et les produits.
 * 1. En-tête vert : magasin de cueillette, compte, langue et recherche.
 * 2. Raccourci vers le code QR si une commande est prête.
 * 3. Barre collante : filtres et catégories, qui filtrent la grille sur place.
 * 4. Sélection de saison (avec la disponibilité dans le magasin choisi), puis tous les produits.
 */
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { catalogApi, type StockStatus } from "../api/catalog";
import { commerce, type OrderSummary } from "../api/commerce";
import { FilterBar, type Filters, FilterSheet } from "../components/Filters";
import { Icon, Logo } from "../components/Icon";
import { SectionTitle } from "../components/layout";
import { ProductGrid, usePagedProducts } from "../components/ProductGrid";
import { ProductTile } from "../components/ProductTile";
import { Button, Eyebrow, PressableCard, T } from "../components/ui";
import { useAsync } from "../hooks/useAsync";
import { localized } from "../i18n";
import { useApp } from "../state/AppContext";
import { useNav } from "../state/Navigation";
import { colors, gutter, radius, shadow, space, touch } from "../theme/tokens";

const SEASONAL_SLUG = "saisonnier";
/** L'accueil montre un aperçu; « Voir les N produits » ouvre le catalogue avec les mêmes filtres. */
const PREVIEW = 6;
const DEFAULTS: Filters = { categoryId: null, sort: "newest" };

function isWinter(now = new Date()): boolean {
  const month = now.getMonth();
  return month >= 10 || month <= 2;
}

export function HomeScreen() {
  const { t, lang, user, storeId, cartVersion, pickupCache } = useApp();
  const nav = useNav();
  const [filters, setFilters] = useState<Filters>(DEFAULTS);
  const [panel, setPanel] = useState(false);

  const categories = useAsync(() => catalogApi.categories(), []);
  const tree = categories.data ?? [];
  const seasonal = tree.find((c) => c.slug === SEASONAL_SLUG) ?? null;

  const products = usePagedProducts(
    (page) =>
      catalogApi.products({
        page,
        size: PREVIEW,
        categoryId: filters.categoryId,
        sort: filters.sort,
        lang,
      }),
    [filters.categoryId, filters.sort, lang],
  );
  const picks = useAsync(
    () =>
      seasonal
        ? catalogApi.products({ categoryId: seasonal.id, size: 8, lang })
        : Promise.resolve(null),
    [seasonal?.id, lang],
  );

  // Disponibilité de la sélection dans le magasin choisi (pastille sur l'image).
  const [stock, setStock] = useState<Record<string, StockStatus>>({});
  useEffect(() => {
    const items = picks.data?.items ?? [];
    if (!storeId || !items.length) return setStock({});
    let active = true;
    void Promise.all(
      items.map((p) =>
        catalogApi.availability(p.id).then(
          (list) =>
            [p.id, list.find((a) => a.store_id === storeId)?.status] as const,
          () => [p.id, undefined] as const,
        ),
      ),
    ).then((pairs) => {
      if (!active) return;
      const next: Record<string, StockStatus> = {};
      for (const [id, status] of pairs) if (status) next[id] = status;
      setStock(next);
    });
    return () => {
      active = false;
    };
  }, [picks.data, storeId]);

  // Commande prête à récupérer : raccourci vers le code QR.
  const [ready, setReady] = useState<OrderSummary | null>(null);
  useEffect(() => {
    if (!user) return setReady(null);
    let active = true;
    commerce.orders(1).then(
      (page) =>
        active &&
        setReady(
          page.items.find((o) => o.status === "ready_for_pickup") ?? null,
        ),
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [user, cartVersion]);

  // Hors ligne, le dernier code QR chargé reste accessible depuis l'accueil.
  const cachedReady =
    pickupCache && Date.parse(pickupCache.expires_at) > Date.now()
      ? { id: pickupCache.order_id, number: pickupCache.number }
      : null;
  const shortcut = ready
    ? { id: ready.id, number: ready.number }
    : user
      ? null
      : cachedReady;

  const filtered = filters.categoryId !== null || filters.sort !== "newest";
  const showPicks = !filtered && !!seasonal && !!picks.data?.items.length;
  const seasonTitle = seasonal
    ? isWinter()
      ? t.home.seasonal
      : localized(seasonal, "name", lang)
    : "";

  return (
    <View style={styles.screen}>
      <ProductGrid
        data={products}
        header={<Hero shortcut={shortcut} />}
        bar={
          <FilterBar
            categories={tree}
            filters={filters}
            rootId={null}
            onChange={setFilters}
            onOpen={() => setPanel(true)}
          />
        }
        afterBar={
          <View style={styles.after}>
            {showPicks && seasonal && (
              <View style={styles.picks}>
                <SectionTitle
                  title={seasonTitle}
                  action={{
                    label: t.common.seeAll,
                    onPress: () =>
                      nav.push({ name: "catalog", categoryId: seasonal.id }),
                  }}
                />
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.rail}
                  style={styles.railScroll}
                  decelerationRate="fast"
                  snapToInterval={RAIL_ITEM + space.md}
                >
                  {picks.data?.items.map((product) => (
                    <ProductTile
                      key={product.id}
                      product={product}
                      stock={stock[product.id]}
                      onPress={() =>
                        nav.push({ name: "product", id: product.id })
                      }
                      style={styles.railItem}
                    />
                  ))}
                </ScrollView>
              </View>
            )}
            <SectionTitle
              title={
                filtered && products.status === "success"
                  ? t.catalog.count(products.total)
                  : t.home.allProducts
              }
            />
          </View>
        }
        paged={false}
        footer={
          products.total > products.items.length ? (
            <View style={styles.more}>
              <Button
                label={t.catalog.show(products.total)}
                tone="secondary"
                icon="grid"
                onPress={() =>
                  nav.push({
                    name: "catalog",
                    categoryId: filters.categoryId,
                    sort: filters.sort,
                  })
                }
              />
            </View>
          ) : undefined
        }
        emptyText={t.catalog.empty}
        errorText={t.catalog.loadError}
        emptyAction={
          filtered
            ? { label: t.catalog.reset, onPress: () => setFilters(DEFAULTS) }
            : undefined
        }
        onRefresh={() => {
          products.reload();
          categories.reload();
          picks.reload();
        }}
      />
      <FilterSheet
        visible={panel}
        categories={tree}
        filters={filters}
        defaults={DEFAULTS}
        onApply={setFilters}
        onClose={() => setPanel(false)}
      />
    </View>
  );
}

function Hero({
  shortcut,
}: {
  shortcut: { id: string; number: string } | null;
}) {
  const { t, lang, setLanguage, user, storeLabel } = useApp();
  const nav = useNav();
  const insets = useSafeAreaInsets();
  return (
    <View>
      <View
        style={[
          styles.hero,
          { paddingTop: insets.top + space.lg },
          shortcut && styles.heroWithCard,
        ]}
      >
        <View style={styles.heroTop}>
          <Logo size={38} color={colors.onGreen} detail={colors.green900} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${t.home.storeLabel} : ${storeLabel || t.home.chooseStore}`}
            onPress={() => nav.open({ name: "stores" })}
            style={styles.storeButton}
            hitSlop={8}
          >
            <T variant="small" color={colors.onGreenMuted} numberOfLines={1}>
              {user ? t.home.helloName(user.first_name) : t.home.storeLabel}
            </T>
            <View style={styles.storeRow}>
              <T
                variant="heading"
                color={colors.onGreen}
                numberOfLines={1}
                style={styles.storeName}
              >
                {storeLabel || t.home.chooseStore}
              </T>
              <Icon
                name="chevronDown"
                size={18}
                color={colors.onGreen}
                strokeWidth={2.2}
              />
            </View>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={user ? t.home.account : t.home.signIn}
            onPress={() =>
              user
                ? nav.push({ name: "profile" })
                : nav.open({ name: "auth", mode: "signIn", reason: "account" })
            }
            style={({ pressed }) => [
              styles.chip,
              pressed && styles.chipPressed,
            ]}
          >
            <Icon name="user" size={20} color={colors.onGreen} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.language.switchLabel}
            onPress={() => setLanguage(lang === "fr" ? "en" : "fr")}
            style={({ pressed }) => [
              styles.chip,
              pressed && styles.chipPressed,
            ]}
          >
            <T variant="label" color={colors.onGreen} style={styles.langText}>
              {t.language.switchTo}
            </T>
          </Pressable>
        </View>

        <Pressable
          accessibilityRole="search"
          accessibilityLabel={t.search.placeholder}
          onPress={() => nav.push({ name: "search" })}
          style={({ pressed }) => [
            styles.search,
            pressed && styles.searchPressed,
          ]}
        >
          <Icon name="search" size={20} color={colors.ink2} />
          <T variant="body" color={colors.muted} numberOfLines={1}>
            {t.home.searchPlaceholder}
          </T>
        </Pressable>
      </View>

      {shortcut && (
        <PressableCard
          onPress={() => nav.open({ name: "pickup", orderId: shortcut.id })}
          accessibilityLabel={`${t.home.readyEyebrow}. ${t.home.readyTitle(shortcut.number)}. ${t.home.readyHint}`}
          style={styles.readyCard}
        >
          <View style={styles.readyIcon}>
            <Icon name="qr" size={26} color={colors.onGreen} />
          </View>
          <View style={styles.flex}>
            <Eyebrow color={colors.green800}>{t.home.readyEyebrow}</Eyebrow>
            <T variant="bodyStrong" numberOfLines={1}>
              {t.home.readyTitle(shortcut.number)}
            </T>
            <T variant="small" color={colors.muted}>
              {t.home.readyHint}
            </T>
          </View>
          <Icon name="chevronRight" size={20} color={colors.ink2} />
        </PressableCard>
      )}
    </View>
  );
}

const RAIL_ITEM = 164;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1, backgroundColor: colors.bg },
  hero: {
    backgroundColor: colors.green900,
    paddingHorizontal: gutter,
    paddingBottom: space.xl,
    gap: space.xl,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
  },
  heroWithCard: { paddingBottom: 60 },
  heroTop: { flexDirection: "row", alignItems: "center", gap: space.sm },
  storeButton: {
    flex: 1,
    minHeight: touch,
    justifyContent: "center",
    marginLeft: space.xs,
  },
  storeRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  storeName: { flexShrink: 1 },
  chip: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.onGreenBorder,
    backgroundColor: colors.onGreenSubtle,
    alignItems: "center",
    justifyContent: "center",
  },
  chipPressed: { backgroundColor: "rgba(255,255,255,0.24)" },
  langText: { fontFamily: "Geist_600SemiBold", letterSpacing: 0.4 },
  search: {
    minHeight: 54,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    paddingHorizontal: space.lg,
  },
  searchPressed: { backgroundColor: colors.surface2 },

  readyCard: {
    marginTop: -42,
    marginHorizontal: space.md,
    padding: space.lg,
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    backgroundColor: colors.green50,
    borderColor: colors.green100,
    ...shadow.card,
  },
  readyIcon: {
    width: 52,
    height: 52,
    borderRadius: radius.md,
    backgroundColor: colors.green900,
    alignItems: "center",
    justifyContent: "center",
  },

  after: { paddingHorizontal: gutter, paddingTop: space.md },
  picks: { marginBottom: space.xxl },
  railScroll: { marginHorizontal: -gutter },
  rail: { paddingHorizontal: gutter, gap: space.md },
  railItem: { width: RAIL_ITEM },
  more: { paddingHorizontal: gutter, marginTop: -space.sm },
});
