/** Choix du magasin de cueillette (A-ORD-02) : adresse et heures du jour. */
import { useState } from "react";
import { ScrollView, StyleSheet } from "react-native";

import { hoursToday } from "../api/catalog";
import { shortStoreName } from "../api/commerce";
import { Sheet, SheetOption } from "../components/Sheet";
import { Banner, ErrorState, Loading, T } from "../components/ui";
import { formatHour } from "../i18n";
import { apiErrorText, useApp } from "../state/AppContext";
import { colors, space } from "../theme/tokens";

export function StorePicker({ onClose }: { onClose: () => void }) {
  const { t, lang, stores, storesError, reloadStores, storeId, selectStore } =
    useApp();
  const [failure, setFailure] = useState<string | null>(null);

  async function choose(id: string) {
    setFailure(null);
    try {
      await selectStore(id);
      onClose();
    } catch (error) {
      setFailure(apiErrorText(t, error));
    }
  }

  return (
    <Sheet visible title={t.store.title} onClose={onClose}>
      <T variant="small" color={colors.muted}>
        {t.store.subtitle}
      </T>
      {failure && <Banner tone="danger">{failure}</Banner>}
      {storesError && !stores ? (
        <ErrorState message={t.common.networkError} onRetry={reloadStores} />
      ) : !stores ? (
        <Loading />
      ) : (
        <ScrollView contentContainerStyle={styles.list}>
          {stores.map((store) => {
            const hours = hoursToday(store);
            return (
              <SheetOption
                key={store.id}
                label={shortStoreName(store.name)}
                detail={`${store.address}\n${hours ? t.store.openToday(formatHour(hours[0], lang), formatHour(hours[1], lang)) : t.store.closedToday}`}
                selected={store.id === storeId}
                onPress={() => void choose(store.id)}
              />
            );
          })}
        </ScrollView>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.sm, paddingTop: space.xs },
});
