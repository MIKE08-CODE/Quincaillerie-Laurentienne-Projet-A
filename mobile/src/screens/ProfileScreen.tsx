/** Mon compte (A-PRV-01) : nom, langue, consentement aux promotions et déconnexion. */
import { useState } from "react";
import {
  KeyboardAvoidingView,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from "react-native";

import { nativeSession } from "../api/session";
import { PRIVACY_URL } from "../config";
import { Icon } from "../components/Icon";
import { PrivacyRights } from "../components/PrivacyRights";
import { Header, useBottomSpace } from "../components/layout";
import {
  Banner,
  Button,
  Card,
  Divider,
  Segmented,
  T,
  TextField,
  TextLink,
} from "../components/ui";
import { type Language, messages } from "../i18n";
import { apiErrorText, useApp } from "../state/AppContext";
import { useNav } from "../state/Navigation";
import { colors, gutter, space } from "../theme/tokens";
import { errorText, LIMITS, validateName } from "../validation/rules";

export function ProfileScreen() {
  const { t, user, setUser, setLanguage, signOut } = useApp();
  const nav = useNav();
  const bottom = useBottomSpace();
  const [firstName, setFirstName] = useState(user?.first_name ?? "");
  const [lastName, setLastName] = useState(user?.last_name ?? "");
  const [language, setLang] = useState<Language>(user?.language ?? "fr");
  const [marketing, setMarketing] = useState(user?.marketing_opt_in ?? false);
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [notice, setNotice] = useState<{
    tone: "success" | "danger";
    text: string;
  } | null>(null);

  if (!user) return null;

  const errors = {
    firstName: validateName(firstName),
    lastName: validateName(lastName),
  };
  const changes = {
    ...(firstName.trim() !== user.first_name && {
      first_name: firstName.trim(),
    }),
    ...(lastName.trim() !== user.last_name && { last_name: lastName.trim() }),
    ...(language !== user.language && { language }),
    ...(marketing !== user.marketing_opt_in && { marketing_opt_in: marketing }),
  };
  const dirty = Object.keys(changes).length > 0;

  async function save() {
    setNotice(null);
    if (errors.firstName || errors.lastName || !dirty) return;
    setBusy(true);
    try {
      const updated = await nativeSession.updateProfile(changes);
      setUser(updated);
      setLanguage(updated.language);
      setNotice({
        tone: "success",
        text: messages(updated.language).profile.saved,
      });
    } catch (error) {
      setNotice({ tone: "danger", text: apiErrorText(t, error) });
    } finally {
      setBusy(false);
    }
  }

  async function leave() {
    setLeaving(true);
    await signOut();
    nav.reset("home");
  }

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <Header title={t.profile.title} subtitle={user.email} onBack={nav.back} />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: bottom }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {!user.is_email_verified && (
          <Banner tone="warning">{`${t.profile.emailNotVerified}. ${t.checkout.verifyEmail}`}</Banner>
        )}
        {notice && <Banner tone={notice.tone}>{notice.text}</Banner>}

        <T variant="caption" color={colors.muted} style={styles.upper}>
          {t.profile.details}
        </T>
        <Card style={styles.card}>
          <TextField
            label={t.auth.firstName}
            value={firstName}
            onChangeText={setFirstName}
            autoComplete="given-name"
            maxLength={LIMITS.nameMax + 10}
            error={errorText(t, errors.firstName, LIMITS.nameMax)}
          />
          <TextField
            label={t.auth.lastName}
            value={lastName}
            onChangeText={setLastName}
            autoComplete="family-name"
            maxLength={LIMITS.nameMax + 10}
            error={errorText(t, errors.lastName, LIMITS.nameMax)}
          />
        </Card>

        <T variant="caption" color={colors.muted} style={styles.upper}>
          {t.profile.communication}
        </T>
        <Card style={styles.card}>
          <View style={styles.field}>
            <T variant="label" color={colors.ink2}>
              {t.profile.language}
            </T>
            <Segmented
              options={[
                { key: "fr", label: t.profile.french },
                { key: "en", label: t.profile.english },
              ]}
              value={language}
              onChange={setLang}
              style={styles.segmented}
            />
          </View>
          <Divider />
          <View style={styles.switchRow}>
            <View style={styles.flex}>
              <T variant="label">{t.profile.marketing}</T>
              <T variant="small" color={colors.muted}>
                {t.profile.marketingHint}
              </T>
            </View>
            <Switch
              value={marketing}
              onValueChange={setMarketing}
              accessibilityLabel={t.profile.marketing}
              trackColor={{ true: colors.green700, false: colors.lineStrong }}
              thumbColor={colors.surface}
            />
          </View>
        </Card>

        <Button
          label={t.common.save}
          onPress={() => void save()}
          loading={busy}
          disabled={!dirty}
        />

        <View style={styles.privacy}>
          <Icon name="shield" size={20} color={colors.green900} />
          <View style={styles.flex}>
            <T variant="small" color={colors.ink2}>
              {t.profile.privacyText}
            </T>
            <TextLink
              label={t.auth.privacyLink}
              onPress={() => void Linking.openURL(PRIVACY_URL)}
            />
          </View>
        </View>

        <PrivacyRights />

        <Button
          label={t.profile.signOut}
          tone="secondary"
          icon="logout"
          onPress={() => void leave()}
          loading={leaving}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: gutter, gap: space.md },
  upper: { textTransform: "uppercase", marginTop: space.md },
  card: { gap: space.lg },
  field: { gap: space.sm },
  segmented: {
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.line,
  },
  switchRow: { flexDirection: "row", alignItems: "center", gap: space.md },
  privacy: {
    flexDirection: "row",
    gap: space.md,
    padding: space.lg,
    marginTop: space.md,
    borderRadius: 14,
    backgroundColor: colors.green50,
  },
});
