/** Mot de passe oublié (A-AUTH-04) : la réponse est la même que le compte existe ou non. */
import { useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { accountApi } from "../api/session";
import { Header } from "../components/layout";
import { Banner, Button, T, TextField } from "../components/ui";
import { apiErrorText, useApp } from "../state/AppContext";
import { useNav } from "../state/Navigation";
import { colors, gutter, space } from "../theme/tokens";
import { errorText, LIMITS, validateEmail } from "../validation/rules";

export function ForgotScreen({ initialEmail = "" }: { initialEmail?: string }) {
  const { t } = useApp();
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState(initialEmail);
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{
    tone: "success" | "danger";
    text: string;
  } | null>(null);
  const error = validateEmail(email);

  async function submit() {
    setSubmitted(true);
    setResult(null);
    if (error) return;
    setBusy(true);
    try {
      await accountApi.forgotPassword(email.trim());
      setResult({ tone: "success", text: t.auth.forgotSent });
    } catch (e) {
      setResult({ tone: "danger", text: apiErrorText(t, e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <Header title={t.auth.forgotTitle} onBack={nav.close} />
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <T variant="body" color={colors.ink2}>
          {t.auth.forgotLead}
        </T>
        {result && <Banner tone={result.tone}>{result.text}</Banner>}
        <TextField
          label={t.auth.email}
          value={email}
          onChangeText={setEmail}
          placeholder={t.auth.emailPlaceholder}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          autoFocus={!initialEmail}
          maxLength={LIMITS.emailMax}
          returnKeyType="send"
          onSubmitEditing={() => void submit()}
          error={submitted ? errorText(t, error) : undefined}
        />
      </ScrollView>
      <View
        style={[styles.footer, { paddingBottom: insets.bottom + space.lg }]}
      >
        {result?.tone === "success" ? (
          <Button label={t.auth.goSignIn} onPress={nav.close} />
        ) : (
          <Button
            label={t.auth.sendLink}
            onPress={() => void submit()}
            loading={busy}
          />
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: {
    paddingHorizontal: gutter,
    gap: space.xl,
    paddingBottom: space.xxl,
  },
  footer: { paddingHorizontal: gutter, paddingTop: space.md },
});
