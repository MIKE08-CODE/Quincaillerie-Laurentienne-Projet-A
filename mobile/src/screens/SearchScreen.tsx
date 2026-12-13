/** Recherche plein texte FR/EN (A-CAT-03), lancée pendant la saisie après une courte pause. */
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { catalogApi } from "../api/catalog";
import { Icon } from "../components/Icon";
import { ProductGrid, usePagedProducts } from "../components/ProductGrid";
import { IconButton, T } from "../components/ui";
import { useApp } from "../state/AppContext";
import { useNav } from "../state/Navigation";
import { colors, fonts, gutter, radius, space } from "../theme/tokens";
import { errorText, LIMITS, validateSearch } from "../validation/rules";

const DEBOUNCE_MS = 300;

export function SearchScreen({ initialQuery = "" }: { initialQuery?: string }) {
  const { t } = useApp();
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const [text, setText] = useState(initialQuery);
  const [query, setQuery] = useState(initialQuery.trim());

  const error = text.trim() ? validateSearch(text) : null;

  useEffect(() => {
    const value = text.trim();
    if (validateSearch(value)) return setQuery("");
    const timer = setTimeout(() => setQuery(value), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text]);

  const results = usePagedProducts(
    (page) =>
      query
        ? catalogApi.search(query, page)
        : Promise.resolve({ items: [], total: 0, page, size: 0 }),
    [query],
  );

  return (
    <View style={styles.screen}>
      <View style={[styles.top, { paddingTop: insets.top + space.md }]}>
        <View style={styles.back}>
          <IconButton
            icon="chevronLeft"
            label={t.common.back}
            onPress={nav.back}
          />
        </View>
        <View style={[styles.box, !!error && styles.boxError]}>
          <Icon name="search" size={20} color={colors.ink2} />
          <TextInput
            value={text}
            onChangeText={setText}
            autoFocus
            placeholder={t.home.searchPlaceholder}
            placeholderTextColor={colors.subtle}
            accessibilityLabel={t.search.placeholder}
            returnKeyType="search"
            autoCorrect={false}
            maxLength={LIMITS.searchMax + 20}
            selectionColor={colors.green700}
            style={styles.input}
          />
          {text.length > 0 && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.search.clear}
              onPress={() => setText("")}
              hitSlop={10}
              style={styles.clear}
            >
              <Icon
                name="close"
                size={16}
                color={colors.onGreen}
                strokeWidth={2.4}
              />
            </Pressable>
          )}
        </View>
      </View>
      {error && (
        <T
          variant="small"
          color={colors.danger}
          style={styles.message}
          accessibilityRole="alert"
        >
          {errorText(t, error, LIMITS.searchMax)}
        </T>
      )}

      {query ? (
        <ProductGrid
          data={results}
          header={
            results.status === "success" && results.items.length > 0 ? (
              <T variant="small" color={colors.muted} style={styles.count}>
                {`${t.search.results(query)} · ${t.catalog.count(results.total)}`}
              </T>
            ) : undefined
          }
          emptyText={t.search.empty(query)}
          errorText={t.catalog.loadError}
        />
      ) : (
        !error && (
          <View style={styles.hint}>
            <T variant="body" color={colors.muted}>
              {t.search.hint}
            </T>
          </View>
        )
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  top: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.xs,
    paddingHorizontal: gutter,
    paddingBottom: space.lg,
  },
  back: { marginLeft: -space.md },
  box: {
    flex: 1,
    minHeight: 52,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.green800,
    backgroundColor: colors.surface,
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: space.lg,
    paddingRight: space.sm,
    gap: space.sm,
  },
  boxError: { borderColor: colors.danger },
  input: {
    flex: 1,
    minHeight: 48,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.ink,
  },
  clear: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.subtle,
    alignItems: "center",
    justifyContent: "center",
  },
  message: {
    paddingHorizontal: gutter,
    marginTop: -space.sm,
    marginBottom: space.md,
  },
  count: { marginBottom: space.md, paddingHorizontal: gutter },
  hint: { paddingHorizontal: gutter, paddingTop: space.sm },
});
