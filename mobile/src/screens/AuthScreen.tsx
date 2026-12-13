/**
 * Connexion et création de compte (maquette 4; A-AUTH-01 à 04).
 *
 * Principes pour que personne ne se perde :
 * - une seule sortie, toujours au même endroit (flèche Retour en haut, ou bouton Retour d'Android);
 *   dans une étape (code MFA, courriel envoyé), Retour ramène au formulaire au lieu de tout fermer;
 * - le texte d'accueil dit pourquoi la connexion est demandée (payer, suivre ses commandes...);
 * - le courriel saisi suit le client d'un onglet à l'autre;
 * - chaque champ est vérifié quand on le quitte, avec les règles de l'API; à l'envoi, le curseur va
 *   au premier champ à corriger;
 * - chaque erreur propose la suite logique (se connecter avec ce courriel, mot de passe oublié...).
 */
import { StatusBar } from "expo-status-bar";
import {
  type ComponentRef,
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  KeyboardAvoidingView,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ApiError } from "../api/client";
import { accountApi, nativeSession } from "../api/session";
import { PRIVACY_URL } from "../config";
import { Icon, Logo } from "../components/Icon";
import {
  Banner,
  Button,
  Checkbox,
  IconButton,
  Segmented,
  T,
  TextField,
  TextLink,
} from "../components/ui";
import type { Language, Messages } from "../i18n";
import { apiErrorText, useApp } from "../state/AppContext";
import { type AuthReason, useNav } from "../state/Navigation";
import { colors, gutter, radius, space } from "../theme/tokens";
import {
  errorText,
  isCommonPassword,
  LIMITS,
  type RuleError,
  validateEmail,
  validateName,
  validateNewPassword,
  validateOtp,
  validateRequired,
} from "../validation/rules";

type Mode = "signIn" | "register";
type Step =
  | { name: "form" }
  | { name: "mfa"; token: string }
  | { name: "registered"; email: string };
type Input = ComponentRef<typeof TextInput>;
type Draft = {
  firstName: string;
  lastName: string;
  language: Language;
  consent: boolean;
  marketing: boolean;
};

/** Délai avant de pouvoir renvoyer le courriel de confirmation. */
const RESEND_DELAY_S = 60;

function authError(t: Messages, error: unknown): string {
  if (error instanceof ApiError) {
    const known = t.auth.errors[error.code as keyof Messages["auth"]["errors"]];
    if (known) return known;
    if (["insufficient_role", "session_incomplete"].includes(error.code))
      return t.auth.staffNotAllowed;
  }
  return apiErrorText(t, error);
}

/** Met le curseur dans le premier champ en erreur. */
function focusFirst(fields: [RuleError, RefObject<Input | null>][]) {
  fields.find(([error]) => error)?.[1].current?.focus();
}

export function AuthScreen({
  initialMode,
  reason,
}: {
  initialMode: Mode;
  reason: AuthReason;
}) {
  const { t, lang } = useApp();
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [step, setStep] = useState<Step>({ name: "form" });
  const [email, setEmail] = useState("");
  const [draft, setDraft] = useState<Draft>({
    firstName: "",
    lastName: "",
    language: lang,
    consent: false,
    marketing: false,
  });

  // Retour (flèche ou bouton Android) : d'abord l'étape précédente, ensuite seulement la sortie.
  const inStep = step.name !== "form";
  useEffect(() => {
    nav.setBackInterceptor(() => {
      if (!inStep) return false;
      setStep({ name: "form" });
      return true;
    });
    return () => nav.setBackInterceptor(null);
  }, [inStep, nav]);

  const title =
    step.name === "mfa"
      ? t.auth.mfaTitle
      : step.name === "registered"
        ? t.auth.registeredTitle
        : mode === "signIn"
          ? t.auth.welcomeBack
          : t.auth.welcome;
  const lead =
    step.name === "mfa"
      ? t.auth.mfaLead
      : step.name === "registered"
        ? t.auth.registeredText(step.email)
        : mode === "signIn"
          ? t.auth.leads[reason]
          : t.auth.registerLead;

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <StatusBar style="light" />
      <View
        style={[
          styles.hero,
          { paddingTop: insets.top + space.md },
          step.name === "form" && styles.heroTabs,
        ]}
      >
        <View style={styles.heroTop}>
          <View style={styles.back}>
            <IconButton
              icon="chevronLeft"
              tone="onGreen"
              label={inStep ? t.auth.backToSignIn : t.common.back}
              onPress={() => (inStep ? setStep({ name: "form" }) : nav.close())}
            />
          </View>
          <Logo size={36} color={colors.onGreen} detail={colors.green900} />
        </View>
        <T variant="display" color={colors.onGreen} accessibilityRole="header">
          {title}
        </T>
        <T variant="body" color={colors.onGreenMuted}>
          {lead}
        </T>
      </View>

      {step.name === "form" && (
        <Segmented
          options={[
            { key: "signIn", label: t.auth.signIn },
            { key: "register", label: t.auth.register },
          ]}
          value={mode}
          onChange={setMode}
          style={styles.tabs}
        />
      )}

      {step.name === "form" && mode === "signIn" && (
        <SignInForm
          email={email}
          setEmail={setEmail}
          onMfa={(token) => setStep({ name: "mfa", token })}
        />
      )}
      {step.name === "form" && mode === "register" && (
        <RegisterForm
          email={email}
          setEmail={setEmail}
          draft={draft}
          setDraft={setDraft}
          onDone={(sentTo) => setStep({ name: "registered", email: sentTo })}
          onSignInInstead={() => setMode("signIn")}
        />
      )}
      {step.name === "mfa" && (
        <MfaForm
          token={step.token}
          onExpired={() => setStep({ name: "form" })}
        />
      )}
      {step.name === "registered" && (
        <Registered
          email={step.email}
          onSignIn={() => {
            setMode("signIn");
            setStep({ name: "form" });
          }}
          onChangeEmail={() => {
            setMode("register");
            setStep({ name: "form" });
          }}
        />
      )}
    </KeyboardAvoidingView>
  );
}

/** Corps défilant avec le bouton principal fixé en bas, à portée du pouce (ENF-09). */
function FormBody({
  children,
  footer,
}: {
  children: ReactNode;
  footer: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <>
      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.form}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {children}
      </ScrollView>
      <View
        style={[styles.footer, { paddingBottom: insets.bottom + space.lg }]}
      >
        {footer}
      </View>
    </>
  );
}

function SignInForm({
  email,
  setEmail,
  onMfa,
}: {
  email: string;
  setEmail: (value: string) => void;
  onMfa: (token: string) => void;
}) {
  const { t, signIn, notify } = useApp();
  const nav = useNav();
  const [password, setPassword] = useState("");
  const [touched, setTouched] = useState({ email: false, password: false });
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const emailRef = useRef<Input>(null);
  const passwordRef = useRef<Input>(null);

  const emailError = validateEmail(email);
  const passwordError = validateRequired(password);
  const show = (field: keyof typeof touched, error: RuleError) =>
    submitted || touched[field] ? errorText(t, error) : undefined;

  async function submit() {
    setSubmitted(true);
    setFailure(null);
    if (emailError || passwordError) {
      focusFirst([
        [emailError, emailRef],
        [passwordError, passwordRef],
      ]);
      return;
    }
    setBusy(true);
    try {
      const result = await nativeSession.login(email.trim(), password);
      setPassword("");
      if ("mfa_token" in result) return onMfa(result.mfa_token);
      await signIn(result);
      notify(t.auth.welcomeName(result.first_name));
      nav.close();
    } catch (error) {
      setFailure(authError(t, error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <FormBody
      footer={
        <Button
          label={t.auth.signIn}
          onPress={() => void submit()}
          loading={busy}
        />
      }
    >
      {failure && <Banner tone="danger">{failure}</Banner>}
      <TextField
        ref={emailRef}
        label={t.auth.email}
        value={email}
        onChangeText={setEmail}
        onBlur={() => email && setTouched((s) => ({ ...s, email: true }))}
        placeholder={t.auth.emailPlaceholder}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="username"
        returnKeyType="next"
        submitBehavior="submit"
        maxLength={LIMITS.emailMax}
        onSubmitEditing={() => passwordRef.current?.focus()}
        error={show("email", emailError)}
      />
      <TextField
        ref={passwordRef}
        label={t.auth.password}
        value={password}
        onChangeText={setPassword}
        secure
        autoCapitalize="none"
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        maxLength={LIMITS.passwordMax}
        onSubmitEditing={() => void submit()}
        error={show("password", passwordError)}
      />
      <TextLink
        label={t.auth.forgot}
        onPress={() => nav.open({ name: "forgot", email: email.trim() })}
      />
    </FormBody>
  );
}

function MfaForm({
  token,
  onExpired,
}: {
  token: string;
  onExpired: () => void;
}) {
  const { t, signIn, notify } = useApp();
  const nav = useNav();
  const [code, setCode] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const error = validateOtp(code);

  async function submit(value = code) {
    setSubmitted(true);
    setFailure(null);
    if (validateOtp(value) || busy) return;
    setBusy(true);
    try {
      const user = await nativeSession.verify(token, value);
      await signIn(user);
      notify(t.auth.welcomeName(user.first_name));
      nav.close();
    } catch (e) {
      if (e instanceof ApiError && e.code === "mfa_token_invalid") onExpired();
      setFailure(authError(t, e));
      setCode("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <FormBody
      footer={
        <Button
          label={t.auth.verify}
          onPress={() => void submit()}
          loading={busy}
        />
      }
    >
      {failure && <Banner tone="danger">{failure}</Banner>}
      <TextField
        label={t.auth.mfaCode}
        value={code}
        onChangeText={(v) => {
          const digits = v.replace(/\D/g, "").slice(0, 6);
          setCode(digits);
          // Six chiffres saisis : vérification immédiate, sans chercher le bouton.
          if (digits.length === 6) void submit(digits);
        }}
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        autoFocus
        maxLength={6}
        hint={t.auth.mfaHelp}
        error={submitted && code.length > 0 ? errorText(t, error) : undefined}
      />
    </FormBody>
  );
}

function RegisterForm({
  email,
  setEmail,
  draft,
  setDraft,
  onDone,
  onSignInInstead,
}: {
  email: string;
  setEmail: (value: string) => void;
  draft: Draft;
  setDraft: (update: (d: Draft) => Draft) => void;
  onDone: (email: string) => void;
  onSignInInstead: () => void;
}) {
  const { t } = useApp();
  const [password, setPassword] = useState("");
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [emailTaken, setEmailTaken] = useState(false);
  const [serverPassword, setServerPassword] = useState<RuleError>(null);
  const refs = {
    firstName: useRef<Input>(null),
    lastName: useRef<Input>(null),
    email: useRef<Input>(null),
    password: useRef<Input>(null),
  };
  const update = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));
  const blur = (field: string, value: string) => () =>
    value && setTouched((s) => ({ ...s, [field]: true }));

  const context = {
    email,
    firstName: draft.firstName,
    lastName: draft.lastName,
  };
  const errors = {
    firstName: validateName(draft.firstName),
    lastName: validateName(draft.lastName),
    email: validateEmail(email),
    password: validateNewPassword(password, context),
    consent: (draft.consent ? null : "consent") as RuleError,
  };
  const show = (key: keyof typeof errors, max?: number) =>
    submitted || touched[key] ? errorText(t, errors[key], max) : undefined;

  async function submit() {
    setSubmitted(true);
    setFailure(null);
    setEmailTaken(false);
    setServerPassword(null);
    if (Object.values(errors).some(Boolean)) {
      focusFirst([
        [errors.firstName, refs.firstName],
        [errors.lastName, refs.lastName],
        [errors.email, refs.email],
        [errors.password, refs.password],
      ]);
      return;
    }
    setBusy(true);
    try {
      await accountApi.register({
        email: email.trim(),
        password,
        first_name: draft.firstName.trim(),
        last_name: draft.lastName.trim(),
        language: draft.language,
        accept_privacy_policy: true,
        marketing_opt_in: draft.marketing,
      });
      setPassword("");
      onDone(email.trim());
    } catch (error) {
      if (error instanceof ApiError && error.code.startsWith("password_")) {
        setServerPassword(error.code as RuleError);
        refs.password.current?.focus();
      } else if (
        error instanceof ApiError &&
        error.code === "email_already_registered"
      ) {
        setEmailTaken(true);
      } else {
        setFailure(authError(t, error));
      }
    } finally {
      setBusy(false);
    }
  }

  const typing = password.length > 0;
  const checks = [
    {
      ok: [...password.normalize("NFKC")].length >= LIMITS.passwordMin,
      label: t.auth.errors.password_too_short,
    },
    {
      ok: typing && !isCommonPassword(password),
      label: t.auth.errors.password_too_common,
    },
    {
      ok:
        typing &&
        validateNewPassword(password, context) !==
          "password_contains_personal_info",
      label: t.auth.errors.password_contains_personal_info,
    },
  ];

  return (
    <FormBody
      footer={
        <Button
          label={t.auth.createAccount}
          onPress={() => void submit()}
          loading={busy}
        />
      }
    >
      {failure && <Banner tone="danger">{failure}</Banner>}
      {emailTaken && (
        <View style={styles.taken}>
          <Banner tone="warning">
            {t.auth.errors.email_already_registered}
          </Banner>
          <Button
            label={t.auth.emailTakenAction}
            tone="secondary"
            onPress={onSignInInstead}
          />
        </View>
      )}
      <View style={styles.row}>
        <View style={styles.flex}>
          <TextField
            ref={refs.firstName}
            label={t.auth.firstName}
            value={draft.firstName}
            onChangeText={(v) => update("firstName", v)}
            onBlur={blur("firstName", draft.firstName)}
            autoComplete="given-name"
            textContentType="givenName"
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => refs.lastName.current?.focus()}
            maxLength={LIMITS.nameMax + 10}
            error={show("firstName", LIMITS.nameMax)}
          />
        </View>
        <View style={styles.flex}>
          <TextField
            ref={refs.lastName}
            label={t.auth.lastName}
            value={draft.lastName}
            onChangeText={(v) => update("lastName", v)}
            onBlur={blur("lastName", draft.lastName)}
            autoComplete="family-name"
            textContentType="familyName"
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => refs.email.current?.focus()}
            maxLength={LIMITS.nameMax + 10}
            error={show("lastName", LIMITS.nameMax)}
          />
        </View>
      </View>
      <TextField
        ref={refs.email}
        label={t.auth.email}
        value={email}
        onChangeText={(v) => {
          setEmail(v);
          setEmailTaken(false);
        }}
        onBlur={blur("email", email)}
        placeholder={t.auth.emailPlaceholder}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => refs.password.current?.focus()}
        maxLength={LIMITS.emailMax}
        error={show("email")}
      />
      <View style={styles.field}>
        <TextField
          ref={refs.password}
          label={t.auth.password}
          value={password}
          onChangeText={(v) => {
            setPassword(v);
            setServerPassword(null);
          }}
          onBlur={blur("password", password)}
          secure
          autoCapitalize="none"
          autoComplete="new-password"
          textContentType="newPassword"
          maxLength={LIMITS.passwordMax + 10}
          hint={typing ? undefined : t.auth.passwordHint}
          error={
            serverPassword ? errorText(t, serverPassword) : show("password")
          }
        />
        {typing && !show("password") && !serverPassword && (
          <View style={styles.checks} accessibilityLiveRegion="polite">
            {checks.map((check) => (
              <View key={check.label} style={styles.check}>
                <Icon
                  name={check.ok ? "check" : "close"}
                  size={15}
                  color={check.ok ? colors.ok : colors.subtle}
                  strokeWidth={2.4}
                />
                <T
                  variant="small"
                  color={check.ok ? colors.ok : colors.muted}
                  style={styles.flex}
                >
                  {check.label}
                </T>
              </View>
            ))}
          </View>
        )}
      </View>
      <View style={styles.field}>
        <T variant="label" color={colors.ink2}>
          {t.auth.preferredLanguage}
        </T>
        <Segmented
          options={[
            { key: "fr", label: t.profile.french },
            { key: "en", label: t.profile.english },
          ]}
          value={draft.language}
          onChange={(v) => update("language", v)}
          style={styles.language}
        />
      </View>
      <Checkbox
        checked={draft.consent}
        onChange={(v) => update("consent", v)}
        label={t.auth.consent}
        error={show("consent")}
      />
      <TextLink
        label={t.auth.privacyLink}
        onPress={() => void Linking.openURL(PRIVACY_URL)}
      />
      <Checkbox
        checked={draft.marketing}
        onChange={(v) => update("marketing", v)}
        label={t.auth.marketing}
      />
    </FormBody>
  );
}

function Registered({
  email,
  onSignIn,
  onChangeEmail,
}: {
  email: string;
  onSignIn: () => void;
  onChangeEmail: () => void;
}) {
  const { t } = useApp();
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(RESEND_DELAY_S);
  const [notice, setNotice] = useState<{
    tone: "success" | "danger";
    text: string;
  } | null>(null);

  // Le courriel vient de partir : le renvoi n'est proposé qu'après un court délai, affiché.
  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  async function resend() {
    setBusy(true);
    try {
      await accountApi.resendVerification(email);
      setNotice({ tone: "success", text: t.auth.resent });
      setWait(RESEND_DELAY_S);
    } catch (error) {
      setNotice({ tone: "danger", text: apiErrorText(t, error) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <FormBody footer={<Button label={t.auth.goSignIn} onPress={onSignIn} />}>
      <View style={styles.mail}>
        <Icon name="mail" size={26} color={colors.green900} />
      </View>
      {notice && <Banner tone={notice.tone}>{notice.text}</Banner>}
      <Button
        label={wait > 0 ? t.auth.resendIn(wait) : t.auth.resend}
        tone="secondary"
        icon="mail"
        disabled={wait > 0}
        onPress={() => void resend()}
        loading={busy}
      />
      <TextLink label={t.auth.changeEmail} onPress={onChangeEmail} />
    </FormBody>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1, backgroundColor: colors.bg },
  hero: {
    backgroundColor: colors.green900,
    paddingHorizontal: gutter + 4,
    paddingBottom: space.xxl,
    gap: space.sm,
  },
  heroTabs: { paddingBottom: 56 },
  heroTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: space.xl,
  },
  back: { marginLeft: -space.xs },
  tabs: {
    marginTop: -32,
    marginHorizontal: space.md,
    backgroundColor: colors.green100,
    borderRadius: radius.xl,
  },
  form: {
    paddingHorizontal: gutter,
    paddingTop: space.xxl,
    paddingBottom: space.xxl,
    gap: space.xl,
  },
  footer: {
    paddingHorizontal: gutter,
    paddingTop: space.md,
    backgroundColor: colors.bg,
  },
  row: { flexDirection: "row", gap: space.md },
  field: { gap: space.sm },
  taken: { gap: space.md },
  checks: { gap: 6, paddingTop: 2 },
  check: { flexDirection: "row", alignItems: "flex-start", gap: space.sm },
  language: {
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.line,
  },
  mail: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.green50,
    alignItems: "center",
    justifyContent: "center",
  },
});
