/**
 * Jetons de design de l'application mobile, repris de la refonte web (maquettes v2) :
 * le vert #1E4D3B vient du logo, l'encre #16191A du mot-symbole, le fond « papier » est chaud.
 */
import { Platform, type TextStyle, type ViewStyle } from "react-native";

export const colors = {
  green950: "#143327",
  green900: "#1E4D3B",
  green800: "#255C47",
  green700: "#2F6B53",
  green500: "#6F9A86",
  green300: "#B7CFC3",
  green100: "#E3ECE7",
  green50: "#F0F5F2",

  ink: "#16191A",
  ink2: "#3A413E",
  muted: "#69716D",
  subtle: "#8D9490",
  line: "#E2E3DF",
  lineStrong: "#CFD2CC",
  bg: "#F1F1EF",
  surface: "#FFFFFF",
  surface2: "#F7F7F5",
  media: "#E9EBE8",

  ok: "#1F6B45",
  okBg: "#E3EFE8",
  warn: "#B5700A",
  warnBg: "#FBEFD9",
  danger: "#A12A2A",
  dangerBg: "#F8E4E1",

  onGreen: "#FFFFFF",
  onGreenMuted: "rgba(255,255,255,0.72)",
  onGreenSubtle: "rgba(255,255,255,0.14)",
  onGreenBorder: "rgba(255,255,255,0.22)",
} as const;

export const space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

/** Marge latérale des écrans : la même partout pour un alignement net. */
export const gutter = 18;

export const radius = {
  sm: 10,
  md: 14,
  lg: 18,
  xl: 22,
  pill: 999,
} as const;

/** Cible tactile minimale (WCAG 2.5.5, ENF-09 : utilisable d'une seule main). */
export const touch = 48;

export const fonts = {
  regular: "Geist_400Regular",
  medium: "Geist_500Medium",
  semibold: "Geist_600SemiBold",
  bold: "Geist_700Bold",
  mono: Platform.select({ ios: "Menlo", default: "monospace" }),
} as const;

/** Échelle typographique, resserrée d'environ 1 à 2 points pour un rendu plus compact. */
export const type = {
  display: {
    fontFamily: fonts.semibold,
    fontSize: 26,
    lineHeight: 32,
    letterSpacing: -0.6,
  },
  title: {
    fontFamily: fonts.semibold,
    fontSize: 21,
    lineHeight: 27,
    letterSpacing: -0.4,
  },
  heading: {
    fontFamily: fonts.semibold,
    fontSize: 17,
    lineHeight: 22,
    letterSpacing: -0.2,
  },
  bodyStrong: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 21 },
  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 21 },
  label: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 19 },
  small: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18 },
  caption: {
    fontFamily: fonts.medium,
    fontSize: 11,
    lineHeight: 15,
    letterSpacing: 0.6,
  },
  price: {
    fontFamily: fonts.semibold,
    fontSize: 16,
    lineHeight: 20,
    letterSpacing: -0.2,
  },
} as const satisfies Record<string, TextStyle>;

export const shadow = {
  card: Platform.select<ViewStyle>({
    ios: {
      shadowColor: "#16191A",
      shadowOpacity: 0.06,
      shadowRadius: 10,
      shadowOffset: { width: 0, height: 4 },
    },
    default: { elevation: 1 },
  }),
  floating: Platform.select<ViewStyle>({
    ios: {
      shadowColor: "#143327",
      shadowOpacity: 0.14,
      shadowRadius: 22,
      shadowOffset: { width: 0, height: 10 },
    },
    default: { elevation: 8 },
  }),
} as const;
