/**
 * Filtres du catalogue (A-CAT-01) :
 * - barre collante : bouton « Filtres », tri en un geste et puces de catégories toujours visibles;
 * - panneau complet : catégorie, sous-catégorie et tri, avec le nombre de résultats en direct
 *   (« Voir les 42 produits ») avant de valider, et « Réinitialiser ».
 * Seuls les filtres offerts par l'API sont proposés : catégorie (sous-catégories incluses) et tri.
 */
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";

import {
  catalogApi,
  type CategoryNode,
  type ProductSort,
  SORTS,
} from "../api/catalog";
import { localized } from "../i18n";
import { useApp } from "../state/AppContext";
import { colors, gutter, radius, space } from "../theme/tokens";
import { Icon, type IconName } from "./Icon";
import { Sheet } from "./Sheet";
import { Button, T } from "./ui";

const CATEGORY_ICONS: Record<string, IconName> = {
  outils: "wrench",
  electricite: "zap",
  plomberie: "droplet",
  quincaillerie: "nut",
  peinture: "roller",
  jardinage: "leaf",
  saisonnier: "snowflake",
};

export function categoryIcon(slug: string): IconName {
  return CATEGORY_ICONS[slug] ?? "box";
}

export type Filters = { categoryId: string | null; sort: ProductSort };

/** Chemin racine → catégorie (pour retrouver la catégorie principale d'une sous-catégorie). */
export function findPath(
  nodes: CategoryNode[],
  id: string | null,
): CategoryNode[] {
  if (!id) return [];
  for (const node of nodes) {
    if (node.id === id) return [node];
    const below = findPath(node.children, id);
    if (below.length) return [node, ...below];
  }
  return [];
}

export function Chip({
  label,
  icon,
  selected,
  onPress,
  trailing,
  accessibilityLabel,
}: {
  label: string;
  icon?: IconName;
  selected?: boolean;
  onPress: () => void;
  trailing?: IconName;
  accessibilityLabel?: string;
}) {
  const fg = selected ? colors.onGreen : colors.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      hitSlop={{ top: 4, bottom: 4 }}
      style={({ pressed }) => [
        styles.chip,
        selected && styles.chipOn,
        pressed && styles.chipPressed,
      ]}
    >
      {icon && <Icon name={icon} size={16} color={fg} />}
      <T variant="label" color={fg} style={styles.chipText}>
        {label}
      </T>
      {trailing && (
        <Icon name={trailing} size={15} color={fg} strokeWidth={2.2} />
      )}
    </Pressable>
  );
}

/** Barre de filtres horizontale (à placer en en-tête collant de la liste). */
export function FilterBar({
  categories,
  filters,
  rootId,
  onChange,
  onOpen,
}: {
  categories: CategoryNode[];
  filters: Filters;
  /** Catégorie de départ : ses sous-catégories sont proposées en puces. */
  rootId: string | null;
  onChange: (filters: Filters) => void;
  onOpen: () => void;
}) {
  const { t, lang } = useApp();
  const root = rootId ? findPath(categories, rootId).at(-1) : null;
  const options = root ? root.children : categories;
  const active =
    (filters.categoryId !== rootId ? 1 : 0) +
    (filters.sort !== "newest" ? 1 : 0);

  return (
    <View style={styles.bar}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.barContent}
        keyboardShouldPersistTaps="handled"
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            active ? t.catalog.activeFilters(active) : t.catalog.filters
          }
          onPress={onOpen}
          style={({ pressed }) => [
            styles.filterButton,
            pressed && styles.chipPressed,
          ]}
        >
          <Icon name="sliders" size={18} color={colors.ink} />
          <T variant="label">{t.catalog.filters}</T>
          {active > 0 && (
            <View style={styles.count}>
              <T
                variant="caption"
                color={colors.onGreen}
                style={styles.countText}
              >
                {String(active)}
              </T>
            </View>
          )}
        </Pressable>
        <View style={styles.separator} />
        <Chip
          label={t.catalog.all}
          icon={root ? undefined : "grid"}
          selected={filters.categoryId === rootId}
          onPress={() => onChange({ ...filters, categoryId: rootId })}
        />
        {options.map((c) => (
          <Chip
            key={c.id}
            label={localized(c, "name", lang)}
            icon={root ? undefined : categoryIcon(c.slug)}
            selected={filters.categoryId === c.id}
            onPress={() => onChange({ ...filters, categoryId: c.id })}
          />
        ))}
      </ScrollView>
    </View>
  );
}

/** Panneau complet des filtres, avec aperçu du nombre de résultats avant validation. */
export function FilterSheet({
  visible,
  categories,
  filters,
  defaults,
  onApply,
  onClose,
}: {
  visible: boolean;
  categories: CategoryNode[];
  filters: Filters;
  defaults: Filters;
  onApply: (filters: Filters) => void;
  onClose: () => void;
}) {
  const { t, lang } = useApp();
  const [draft, setDraft] = useState<Filters>(filters);
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    if (visible) setDraft(filters);
  }, [visible, filters]);

  // Nombre de résultats en direct (une seule ligne demandée à l'API).
  useEffect(() => {
    if (!visible) return;
    let active = true;
    setCount(null);
    catalogApi
      .products({
        page: 1,
        size: 1,
        categoryId: draft.categoryId,
        sort: draft.sort,
        lang,
      })
      .then(
        (page) => active && setCount(page.total),
        () => active && setCount(null),
      );
    return () => {
      active = false;
    };
  }, [visible, draft.categoryId, draft.sort, lang]);

  const path = findPath(categories, draft.categoryId);
  const top = path[0] ?? null;

  return (
    <Sheet visible={visible} title={t.catalog.filters} onClose={onClose}>
      <ScrollView
        style={styles.sheetBody}
        contentContainerStyle={styles.sheetContent}
      >
        <T variant="caption" color={colors.muted} style={styles.upper}>
          {t.catalog.category}
        </T>
        <View style={styles.wrap}>
          <Chip
            label={t.catalog.all}
            icon="grid"
            selected={draft.categoryId === null}
            onPress={() => setDraft({ ...draft, categoryId: null })}
          />
          {categories.map((c) => (
            <Chip
              key={c.id}
              label={localized(c, "name", lang)}
              icon={categoryIcon(c.slug)}
              selected={top?.id === c.id}
              onPress={() => setDraft({ ...draft, categoryId: c.id })}
            />
          ))}
        </View>

        {top && top.children.length > 0 && (
          <>
            <T variant="caption" color={colors.muted} style={styles.upper}>
              {`${t.catalog.subcategories} · ${localized(top, "name", lang)}`}
            </T>
            <View style={styles.wrap}>
              <Chip
                label={t.catalog.all}
                selected={draft.categoryId === top.id}
                onPress={() => setDraft({ ...draft, categoryId: top.id })}
              />
              {top.children.map((c) => (
                <Chip
                  key={c.id}
                  label={localized(c, "name", lang)}
                  selected={draft.categoryId === c.id}
                  onPress={() => setDraft({ ...draft, categoryId: c.id })}
                />
              ))}
            </View>
          </>
        )}

        <T variant="caption" color={colors.muted} style={styles.upper}>
          {t.catalog.sortBy}
        </T>
        <View style={styles.wrap}>
          {SORTS.map((key) => (
            <Chip
              key={key}
              label={t.catalog.sorts[key]}
              selected={draft.sort === key}
              onPress={() => setDraft({ ...draft, sort: key })}
            />
          ))}
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <Button
          label={t.catalog.reset}
          tone="quiet"
          onPress={() => setDraft(defaults)}
          style={styles.reset}
        />
        <Button
          label={count === null ? t.catalog.filters : t.catalog.show(count)}
          disabled={count === 0}
          onPress={() => {
            onApply(draft);
            onClose();
          }}
          style={styles.flex}
        />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  upper: { textTransform: "uppercase" },
  bar: { backgroundColor: colors.bg, paddingVertical: space.sm },
  barContent: {
    paddingHorizontal: gutter,
    gap: space.sm,
    alignItems: "center",
  },
  filterButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 40,
    paddingHorizontal: space.md + 2,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.lineStrong,
  },
  count: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 5,
    backgroundColor: colors.green900,
    alignItems: "center",
    justifyContent: "center",
  },
  countText: { fontSize: 11, lineHeight: 13, letterSpacing: 0 },
  separator: { width: 1, height: 22, backgroundColor: colors.lineStrong },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 40,
    paddingHorizontal: space.md + 2,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
  },
  chipOn: { backgroundColor: colors.green900 },
  chipPressed: { opacity: 0.75 },
  chipText: { fontSize: 13.5 },
  sheetBody: { flexGrow: 0 },
  sheetContent: { gap: space.md, paddingBottom: space.lg },
  wrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: space.sm,
    marginBottom: space.sm,
  },
  footer: {
    flexDirection: "row",
    gap: space.sm,
    paddingTop: space.md,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  reset: { paddingHorizontal: space.md },
});
