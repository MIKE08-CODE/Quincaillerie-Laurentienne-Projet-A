/** Feuille glissée depuis le bas (choix du tri, etc.) : se ferme par le fond, le bouton Retour ou Fermer. */
import type { ReactNode } from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useApp } from "../state/AppContext";
import { colors, gutter, radius, space, touch } from "../theme/tokens";
import { Icon } from "./Icon";
import { IconButton, T } from "./ui";

export function Sheet({
  visible,
  title,
  onClose,
  children,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const { t } = useApp();
  const insets = useSafeAreaInsets();
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <Pressable
        style={styles.backdrop}
        onPress={onClose}
        accessibilityLabel={t.common.close}
      />
      <View
        style={[styles.sheet, { paddingBottom: insets.bottom + space.lg }]}
        accessibilityViewIsModal
      >
        <View style={styles.grabber} />
        <View style={styles.head}>
          <T variant="heading" accessibilityRole="header" style={styles.flex}>
            {title}
          </T>
          <IconButton icon="close" label={t.common.close} onPress={onClose} />
        </View>
        {children}
      </View>
    </Modal>
  );
}

/** Option à choix unique d'une feuille. */
export function SheetOption({
  label,
  detail,
  selected,
  onPress,
}: {
  label: string;
  detail?: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.option,
        selected && styles.optionOn,
        pressed && styles.optionPressed,
      ]}
    >
      <View style={styles.flex}>
        <T
          variant={selected ? "bodyStrong" : "body"}
          color={selected ? colors.green900 : colors.ink}
        >
          {label}
        </T>
        {detail ? (
          <T variant="small" color={colors.muted}>
            {detail}
          </T>
        ) : null}
      </View>
      <View style={[styles.radio, selected && styles.radioOn]}>
        {selected && (
          <Icon
            name="check"
            size={14}
            color={colors.onGreen}
            strokeWidth={2.6}
          />
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  backdrop: { flex: 1, backgroundColor: "rgba(20,25,24,0.38)" },
  sheet: {
    backgroundColor: colors.bg,
    borderTopLeftRadius: radius.xl + 4,
    borderTopRightRadius: radius.xl + 4,
    paddingHorizontal: gutter,
    paddingTop: space.sm,
    gap: space.sm,
    maxHeight: "85%",
  },
  grabber: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.lineStrong,
    marginBottom: space.xs,
  },
  head: { flexDirection: "row", alignItems: "center", marginRight: -space.md },
  option: {
    minHeight: touch + 8,
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  optionOn: { borderColor: colors.green800, backgroundColor: colors.green50 },
  optionPressed: { opacity: 0.8 },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: colors.lineStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  radioOn: { backgroundColor: colors.green900, borderColor: colors.green900 },
});
