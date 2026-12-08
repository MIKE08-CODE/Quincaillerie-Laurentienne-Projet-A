/** Conseiller Laurentien : questions-réponses fondées sur la documentation, avec sources citées. */
import { type ComponentRef, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ApiError } from "../api/client";
import { chatApi, type ChatReply } from "../api/commerce";
import { Icon } from "../components/Icon";
import { Header, TAB_BAR_SPACE } from "../components/layout";
import { T } from "../components/ui";
import { useKeyboardVisible } from "../hooks/useKeyboard";
import { apiErrorText, useApp } from "../state/AppContext";
import { colors, fonts, gutter, radius, space } from "../theme/tokens";
import {
  charCount,
  errorText,
  LIMITS,
  validateQuestion,
} from "../validation/rules";

type Message =
  | { id: string; role: "user"; text: string }
  | { id: string; role: "assistant"; reply: ChatReply; feedback?: boolean }
  | { id: string; role: "error"; text: string };

export function AdvisorScreen() {
  const { t, lang } = useApp();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardVisible();
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);
  const session = useRef<string | null>(null);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);

  const error = validateQuestion(text);
  const length = charCount(text.trim());
  const nearLimit = length > LIMITS.questionMax * 0.8;

  async function send(question = text) {
    const value = question.trim();
    setTouched(true);
    if (busy || validateQuestion(value)) return;
    setText("");
    setTouched(false);
    setBusy(true);
    setMessages((m) => [
      ...m,
      { id: `u${Date.now()}`, role: "user", text: value },
    ]);
    try {
      const reply = await chatApi.send(value, lang, session.current);
      session.current = reply.session_id;
      setMessages((m) => [
        ...m,
        { id: reply.message_id, role: "assistant", reply },
      ]);
    } catch (e) {
      const message =
        e instanceof ApiError && e.status === 503
          ? t.advisor.error
          : apiErrorText(t, e, t.advisor.error);
      setMessages((m) => [
        ...m,
        { id: `e${Date.now()}`, role: "error", text: message },
      ]);
    } finally {
      setBusy(false);
    }
  }

  async function rate(id: string, helpful: boolean) {
    setMessages((m) =>
      m.map((msg) =>
        msg.id === id && msg.role === "assistant"
          ? { ...msg, feedback: helpful }
          : msg,
      ),
    );
    await chatApi.feedback(id, helpful).catch(() => undefined);
  }

  const bottom = keyboard ? space.md : TAB_BAR_SPACE + insets.bottom;

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <Header title={t.advisor.title} />
      <ScrollView
        ref={scroll}
        style={styles.flex}
        contentContainerStyle={styles.thread}
        onContentSizeChange={() =>
          scroll.current?.scrollToEnd({ animated: true })
        }
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        {messages.length === 0 && (
          <View style={styles.intro}>
            <T variant="body" color={colors.ink2}>
              {t.advisor.lead}
            </T>
            <View style={styles.suggestions}>
              {t.advisor.suggestions.map((s) => (
                <Pressable
                  key={s}
                  accessibilityRole="button"
                  onPress={() => void send(s)}
                  style={({ pressed }) => [
                    styles.suggestion,
                    pressed && styles.pressed,
                  ]}
                >
                  <T
                    variant="label"
                    color={colors.green900}
                    style={styles.flex}
                  >
                    {s}
                  </T>
                  <Icon name="chevronRight" size={18} color={colors.green900} />
                </Pressable>
              ))}
            </View>
            <T variant="small" color={colors.muted}>
              {t.advisor.disclaimer}
            </T>
          </View>
        )}

        {messages.map((m) =>
          m.role === "user" ? (
            <View key={m.id} style={[styles.bubble, styles.mine]}>
              <T variant="body" color={colors.onGreen} selectable>
                {m.text}
              </T>
            </View>
          ) : m.role === "error" ? (
            <View
              key={m.id}
              style={[styles.bubble, styles.failed]}
              accessibilityRole="alert"
            >
              <T variant="small" color={colors.danger}>
                {m.text}
              </T>
            </View>
          ) : (
            <View key={m.id} style={[styles.bubble, styles.theirs]}>
              <T variant="body" selectable>
                {m.reply.answer}
              </T>
              {m.reply.sources.length > 0 && (
                <View style={styles.sources}>
                  <T
                    variant="caption"
                    color={colors.muted}
                    style={styles.upper}
                  >
                    {t.advisor.sources}
                  </T>
                  {m.reply.sources.map((source) => (
                    <View key={source.source_path} style={styles.source}>
                      <View style={styles.sourceDot} />
                      <T
                        variant="small"
                        color={colors.ink2}
                        style={styles.flex}
                      >
                        {source.title}
                      </T>
                    </View>
                  ))}
                </View>
              )}
              <View style={styles.rate}>
                {m.feedback === undefined ? (
                  <>
                    <RateButton
                      icon="thumbUp"
                      label={t.advisor.helpful}
                      onPress={() => void rate(m.id, true)}
                    />
                    <RateButton
                      icon="thumbDown"
                      label={t.advisor.notHelpful}
                      onPress={() => void rate(m.id, false)}
                    />
                  </>
                ) : (
                  <T variant="small" color={colors.muted}>
                    {t.advisor.thanks}
                  </T>
                )}
              </View>
            </View>
          ),
        )}

        {busy && (
          <View
            style={[styles.bubble, styles.theirs, styles.typing]}
            accessibilityLiveRegion="polite"
          >
            <ActivityIndicator size="small" color={colors.green900} />
            <T variant="small" color={colors.muted}>
              {t.advisor.thinking}
            </T>
          </View>
        )}
      </ScrollView>

      <View style={[styles.composer, { paddingBottom: bottom }]}>
        {touched && error && text.length > 0 && (
          <T variant="small" color={colors.danger} accessibilityRole="alert">
            {errorText(t, error)}
          </T>
        )}
        <View
          style={[
            styles.inputRow,
            !!(touched && error && text) && styles.inputError,
          ]}
        >
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder={t.advisor.placeholder}
            placeholderTextColor={colors.subtle}
            accessibilityLabel={t.advisor.placeholder}
            multiline
            maxLength={LIMITS.questionMax + 50}
            selectionColor={colors.green700}
            style={styles.input}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.advisor.send}
            accessibilityState={{ disabled: busy || !!error }}
            disabled={busy}
            onPress={() => void send()}
            style={({ pressed }) => [
              styles.send,
              (busy || !!error) && styles.sendOff,
              pressed && styles.pressed,
            ]}
          >
            <Icon name="send" size={20} color={colors.onGreen} />
          </Pressable>
        </View>
        {nearLimit && (
          <T
            variant="caption"
            color={length > LIMITS.questionMax ? colors.danger : colors.muted}
            style={styles.counter}
          >
            {`${length} / ${LIMITS.questionMax}`}
          </T>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

function RateButton({
  icon,
  label,
  onPress,
}: {
  icon: "thumbUp" | "thumbDown";
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [styles.rateButton, pressed && styles.pressed]}
    >
      <Icon name={icon} size={17} color={colors.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  upper: { textTransform: "uppercase" },
  pressed: { opacity: 0.7 },
  screen: { flex: 1, backgroundColor: colors.bg },
  thread: { paddingHorizontal: gutter, paddingBottom: space.lg, gap: space.md },
  intro: { gap: space.lg },
  suggestions: { gap: space.sm },
  suggestion: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    minHeight: 52,
    paddingHorizontal: space.lg,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  bubble: {
    maxWidth: "88%",
    borderRadius: radius.lg,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  mine: {
    alignSelf: "flex-end",
    backgroundColor: colors.green900,
    borderBottomRightRadius: 6,
  },
  theirs: {
    alignSelf: "flex-start",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderBottomLeftRadius: 6,
    gap: space.md,
  },
  failed: { alignSelf: "flex-start", backgroundColor: colors.dangerBg },
  typing: { flexDirection: "row", alignItems: "center", gap: space.sm },
  sources: {
    gap: 6,
    paddingTop: space.sm,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  source: { flexDirection: "row", alignItems: "flex-start", gap: space.sm },
  sourceDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.green500,
    marginTop: 7,
  },
  rate: { flexDirection: "row", gap: space.xs, marginLeft: -space.sm },
  rateButton: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 18,
  },
  composer: {
    paddingHorizontal: gutter,
    paddingTop: space.sm,
    gap: 6,
    backgroundColor: colors.bg,
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: space.sm,
    padding: 6,
    paddingLeft: space.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    backgroundColor: colors.surface,
  },
  inputError: { borderColor: colors.danger },
  input: {
    flex: 1,
    minHeight: 42,
    maxHeight: 120,
    paddingVertical: 10,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.ink,
  },
  send: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.green900,
    alignItems: "center",
    justifyContent: "center",
  },
  sendOff: { opacity: 0.4 },
  counter: { alignSelf: "flex-end" },
});
