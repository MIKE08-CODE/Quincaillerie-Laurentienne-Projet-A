/** Droits Loi 25 du client : copie de mes données (A-PRV-02) et suppression du compte (A-PRV-03). */
import { useState } from "react";
import { Share, StyleSheet, Switch, View } from "react-native";

import { ApiError } from "../api/client";
import { nativeSession } from "../api/session";
import { apiErrorText, useApp } from "../state/AppContext";
import { colors, space } from "../theme/tokens";
import { Banner, Button, Card, T, TextField } from "./ui";

export function PrivacyRights() {
  const { t, signOut } = useApp();
  const [password, setPassword] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const exportData = async () => {
    setError(null);
    try {
      const data = await nativeSession.exportData();
      // Partage natif : la personne choisit où garder le fichier (courriel, Fichiers…).
      await Share.share({
        title: t.profile.exportData,
        message: JSON.stringify(data, null, 2),
      });
    } catch (reason) {
      setError(apiErrorText(t, reason));
    }
  };

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await nativeSession.deleteAccount(password);
      setPassword("");
      await signOut();
    } catch (reason) {
      const code = reason instanceof ApiError ? reason.code : "";
      setError(t.profile.deleteErrors[code] ?? apiErrorText(t, reason));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card style={styles.card}>
      <T variant="label">{t.profile.rightsTitle}</T>
      <Button
        label={t.profile.exportData}
        tone="secondary"
        onPress={() => void exportData()}
      />
      <T variant="small" color={colors.muted}>
        {t.profile.deleteBody}
      </T>
      <TextField
        label={t.profile.currentPassword}
        value={password}
        onChangeText={setPassword}
        secure
        autoComplete="current-password"
      />
      <View style={styles.row}>
        <Switch
          value={confirmed}
          onValueChange={setConfirmed}
          accessibilityLabel={t.profile.confirmDelete}
          trackColor={{ true: colors.green700, false: colors.lineStrong }}
          thumbColor={colors.surface}
        />
        <T variant="small" style={styles.flex}>
          {t.profile.confirmDelete}
        </T>
      </View>
      {error && <Banner tone="danger">{error}</Banner>}
      <Button
        label={t.profile.deleteSubmit}
        tone="quiet"
        onPress={() => void remove()}
        loading={busy}
        disabled={!confirmed || !password}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.md },
  row: { flexDirection: "row", alignItems: "center", gap: space.md },
  flex: { flex: 1 },
});
