/** Composants de base : une seule grammaire visuelle pour tous les écrans. */
import { type ComponentRef, type ReactNode, type Ref, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  type PressableProps,
  type StyleProp,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  type TextStyle,
  View,
  type ViewStyle,
} from "react-native";

import { useApp } from "../state/AppContext";
import {
  colors,
  fonts,
  gutter,
  radius,
  shadow,
  space,
  touch,
  type,
} from "../theme/tokens";
import { Icon, type IconName } from "./Icon";

// Texte -----------------------------------------------------------------------
type Variant = keyof typeof type;

export function T({
  variant = "body",
  color = colors.ink,
  style,
  children,
  ...rest
}: {
  variant?: Variant;
  color?: string;
  style?: StyleProp<TextStyle>;
  children: ReactNode;
  numberOfLines?: number;
  accessibilityRole?: "header" | "text" | "alert";
  selectable?: boolean;
}) {
  return (
    <Text style={[type[variant], { color }, style]} {...rest}>
      {children}
    </Text>
  );
}

/** Petite étiquette en capitales (« STATUT », « PRÊTE À RÉCUPÉRER »). */
export function Eyebrow({
  children,
  color = colors.muted,
}: {
  children: ReactNode;
  color?: string;
}) {
  return (
    <T variant="caption" color={color} style={styles.eyebrow}>
      {children}
    </T>
  );
}

// Boutons ---------------------------------------------------------------------
type Tone = "primary" | "secondary" | "light" | "quiet";

export function Button({
  label,
  onPress,
  tone = "primary",
  icon,
  loading = false,
  disabled = false,
  style,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  tone?: Tone;
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const inactive = disabled || loading;
  const text = TONE_TEXT[tone];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        TONE_STYLE[tone],
        pressed && styles.pressed,
        inactive && !loading && styles.disabled,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={text} />
      ) : (
        <>
          {icon && <Icon name={icon} size={20} color={text} />}
          <T variant="bodyStrong" color={text}>
            {label}
          </T>
        </>
      )}
    </Pressable>
  );
}

const TONE_STYLE: Record<Tone, ViewStyle> = {
  primary: { backgroundColor: colors.green900 },
  secondary: {
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: colors.lineStrong,
  },
  light: { backgroundColor: colors.surface },
  quiet: { backgroundColor: "transparent" },
};
const TONE_TEXT: Record<Tone, string> = {
  primary: colors.onGreen,
  secondary: colors.ink,
  light: colors.green900,
  quiet: colors.green900,
};

/** Bouton carré à icône seule (retour, fermer). */
export function IconButton({
  icon,
  label,
  onPress,
  tone = "plain",
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  tone?: "plain" | "onGreen";
}) {
  const onGreen = tone === "onGreen";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [
        styles.iconButton,
        onGreen && styles.iconButtonOnGreen,
        pressed && styles.pressed,
      ]}
    >
      <Icon
        name={icon}
        size={22}
        color={onGreen ? colors.onGreen : colors.ink}
      />
    </Pressable>
  );
}

/** Lien textuel souligné (« Mot de passe oublié? »). */
export function TextLink({
  label,
  onPress,
}: {
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="link"
      onPress={onPress}
      hitSlop={10}
      style={styles.link}
    >
      {({ pressed }) => (
        <T
          variant="label"
          color={pressed ? colors.green700 : colors.green900}
          style={styles.underline}
        >
          {label}
        </T>
      )}
    </Pressable>
  );
}

// Champs ----------------------------------------------------------------------
export function TextField({
  label,
  error,
  hint,
  secure = false,
  optional = false,
  ref,
  ...input
}: {
  ref?: Ref<ComponentRef<typeof TextInput>>;
  label: string;
  error?: string;
  hint?: string;
  secure?: boolean;
  optional?: boolean;
} & Omit<TextInputProps, "style" | "secureTextEntry">) {
  const { t } = useApp();
  const [focused, setFocused] = useState(false);
  const [visible, setVisible] = useState(false);
  return (
    <View style={styles.field}>
      <T variant="label" color={colors.ink2}>
        {label}
        {optional && (
          <T
            variant="small"
            color={colors.subtle}
          >{`  ${t.common.optional}`}</T>
        )}
      </T>
      <View
        style={[
          styles.inputBox,
          focused && styles.inputFocused,
          !!error && styles.inputError,
        ]}
      >
        <TextInput
          {...input}
          ref={ref}
          accessibilityLabel={label}
          accessibilityHint={error ?? hint}
          placeholderTextColor={colors.subtle}
          selectionColor={colors.green700}
          secureTextEntry={secure && !visible}
          onFocus={(e) => {
            setFocused(true);
            input.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            input.onBlur?.(e);
          }}
          style={styles.input}
        />
        {secure && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={visible ? t.auth.hide : t.auth.show}
            onPress={() => setVisible((v) => !v)}
            style={({ pressed }) => [styles.reveal, pressed && styles.pressed]}
          >
            <T variant="label" color={colors.ink2}>
              {visible ? t.auth.hide : t.auth.show}
            </T>
          </Pressable>
        )}
      </View>
      {error ? (
        <View style={styles.fieldMessage} accessibilityLiveRegion="polite">
          <Icon name="alert" size={16} color={colors.danger} />
          <T variant="small" color={colors.danger} style={styles.flex}>
            {error}
          </T>
        </View>
      ) : hint ? (
        <T variant="small" color={colors.muted}>
          {hint}
        </T>
      ) : null}
    </View>
  );
}

export function Checkbox({
  checked,
  onChange,
  label,
  error,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  error?: string;
}) {
  return (
    <View style={styles.field}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        accessibilityLabel={label}
        onPress={() => onChange(!checked)}
        style={styles.checkRow}
      >
        <View
          style={[
            styles.checkBox,
            checked && styles.checkBoxOn,
            !!error && styles.inputError,
          ]}
        >
          {checked && (
            <Icon
              name="check"
              size={16}
              color={colors.onGreen}
              strokeWidth={2.4}
            />
          )}
        </View>
        <T variant="small" color={colors.ink2} style={styles.flex}>
          {label}
        </T>
      </Pressable>
      {error && (
        <T variant="small" color={colors.danger} accessibilityRole="alert">
          {error}
        </T>
      )}
    </View>
  );
}

/** Choix exclusif en pastilles (onglets Connexion / Créer un compte, langue). */
export function Segmented<K extends string>({
  options,
  value,
  onChange,
  style,
}: {
  options: { key: K; label: string }[];
  value: K;
  onChange: (key: K) => void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.segmented, style]} accessibilityRole="tablist">
      {options.map((option) => {
        const active = option.key === value;
        return (
          <Pressable
            key={option.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(option.key)}
            style={[styles.segment, active && styles.segmentActive]}
          >
            <T
              variant={active ? "bodyStrong" : "label"}
              color={active ? colors.ink : colors.ink2}
            >
              {option.label}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

// Surfaces --------------------------------------------------------------------
export function Card({
  children,
  style,
  padded = true,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  padded?: boolean;
}) {
  return (
    <View style={[styles.card, padded && styles.cardPadded, style]}>
      {children}
    </View>
  );
}

/** Carte tactile avec retour visuel discret. */
export function PressableCard({
  children,
  style,
  ...rest
}: { children: ReactNode; style?: StyleProp<ViewStyle> } & Omit<
  PressableProps,
  "style" | "children"
>) {
  return (
    <Pressable
      accessibilityRole="button"
      {...rest}
      style={({ pressed }) => [
        styles.card,
        style,
        pressed && styles.cardPressed,
      ]}
    >
      {children}
    </Pressable>
  );
}

export function Divider({ inset = 0 }: { inset?: number }) {
  return <View style={[styles.divider, { marginLeft: inset }]} />;
}

type BannerTone = "info" | "success" | "warning" | "danger";
const BANNER: Record<BannerTone, { bg: string; fg: string; icon: IconName }> = {
  info: { bg: colors.green50, fg: colors.green900, icon: "alert" },
  success: { bg: colors.okBg, fg: colors.ok, icon: "check" },
  warning: { bg: colors.warnBg, fg: colors.warn, icon: "alert" },
  danger: { bg: colors.dangerBg, fg: colors.danger, icon: "alert" },
};

export function Banner({
  tone = "info",
  children,
}: {
  tone?: BannerTone;
  children: ReactNode;
}) {
  const palette = BANNER[tone];
  return (
    <View
      style={[styles.banner, { backgroundColor: palette.bg }]}
      accessibilityRole={tone === "danger" ? "alert" : undefined}
      accessibilityLiveRegion="polite"
    >
      <Icon name={palette.icon} size={18} color={palette.fg} />
      <T variant="small" color={palette.fg} style={styles.flex}>
        {children}
      </T>
    </View>
  );
}

// États -----------------------------------------------------------------------
export function Loading({ label }: { label?: string }) {
  const { t } = useApp();
  return (
    <View
      style={styles.state}
      accessibilityRole="progressbar"
      accessibilityLabel={label ?? t.common.loading}
    >
      <ActivityIndicator color={colors.green900} />
      <T variant="small" color={colors.muted}>
        {label ?? t.common.loading}
      </T>
    </View>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  const { t } = useApp();
  return (
    <View style={styles.state}>
      <View style={[styles.stateIcon, { backgroundColor: colors.dangerBg }]}>
        <Icon name="alert" color={colors.danger} />
      </View>
      <T
        variant="body"
        color={colors.ink2}
        style={styles.center}
        accessibilityRole="alert"
      >
        {message}
      </T>
      {onRetry && (
        <Button
          label={t.common.retry}
          tone="secondary"
          icon="refresh"
          onPress={onRetry}
        />
      )}
    </View>
  );
}

export function EmptyState({
  icon,
  title,
  text,
  action,
}: {
  icon: IconName;
  title: string;
  text?: string;
  action?: { label: string; onPress: () => void };
}) {
  return (
    <View style={styles.state}>
      <View style={styles.stateIcon}>
        <Icon name={icon} color={colors.green900} />
      </View>
      <T variant="heading" style={styles.center}>
        {title}
      </T>
      {text && (
        <T variant="body" color={colors.muted} style={styles.center}>
          {text}
        </T>
      )}
      {action && (
        <Button
          label={action.label}
          onPress={action.onPress}
          style={styles.stateAction}
        />
      )}
    </View>
  );
}

// Disponibilité ---------------------------------------------------------------
export const STOCK_COLOR = {
  in_stock: colors.ok,
  low_stock: colors.warn,
  out_of_stock: colors.danger,
} as const;

export function StockDot({
  status,
  size = 9,
}: {
  status: keyof typeof STOCK_COLOR;
  size?: number;
}) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: STOCK_COLOR[status],
      }}
    />
  );
}

export const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: "center" },
  eyebrow: { textTransform: "uppercase" },
  pressed: { opacity: 0.72 },
  disabled: { opacity: 0.45 },
  underline: { textDecorationLine: "underline" },

  button: {
    minHeight: 54,
    borderRadius: radius.md,
    paddingHorizontal: space.xl,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space.sm,
  },
  iconButton: {
    width: touch,
    height: touch,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
  },
  iconButtonOnGreen: {
    borderWidth: 1,
    borderColor: colors.onGreenBorder,
    backgroundColor: colors.onGreenSubtle,
  },
  link: { alignSelf: "flex-start", minHeight: 32, justifyContent: "center" },

  field: { gap: space.sm },
  inputBox: {
    minHeight: 54,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    backgroundColor: colors.surface,
    flexDirection: "row",
    alignItems: "center",
  },
  inputFocused: { borderColor: colors.green800, borderWidth: 1.5 },
  inputError: { borderColor: colors.danger },
  input: {
    flex: 1,
    minHeight: 52,
    paddingHorizontal: space.lg,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.ink,
  },
  reveal: {
    marginRight: 6,
    minHeight: 42,
    paddingHorizontal: space.md,
    borderRadius: radius.sm,
    backgroundColor: colors.surface2,
    justifyContent: "center",
  },
  fieldMessage: { flexDirection: "row", gap: 6, alignItems: "flex-start" },
  checkRow: {
    flexDirection: "row",
    gap: space.md,
    alignItems: "flex-start",
    minHeight: touch,
    paddingVertical: 2,
  },
  checkBox: {
    width: 24,
    height: 24,
    marginTop: 1,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: colors.lineStrong,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  checkBoxOn: {
    backgroundColor: colors.green900,
    borderColor: colors.green900,
  },

  segmented: {
    flexDirection: "row",
    padding: 5,
    borderRadius: radius.lg,
    backgroundColor: colors.green100,
    gap: 4,
  },
  segment: {
    flex: 1,
    minHeight: 46,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
  },
  segmentActive: { backgroundColor: colors.surface, ...shadow.card },

  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
  },
  cardPadded: { padding: space.lg },
  cardPressed: { backgroundColor: colors.surface2 },
  divider: { height: 1, backgroundColor: colors.line },
  banner: {
    flexDirection: "row",
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.md,
    alignItems: "flex-start",
  },

  state: {
    alignItems: "center",
    justifyContent: "center",
    gap: space.md,
    paddingVertical: space.xxxl * 1.5,
    paddingHorizontal: gutter + space.lg,
  },
  stateIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.green50,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: space.xs,
  },
  stateAction: { marginTop: space.sm, alignSelf: "stretch" },
});
