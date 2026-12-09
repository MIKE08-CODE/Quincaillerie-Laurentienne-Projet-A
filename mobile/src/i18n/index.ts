/** Textes FR/EN de l'application (ENF-10) : français par défaut, aucune chaîne codée en dur dans les écrans. */
import { en } from "./en";
import { fr, type Messages } from "./fr";

export type Language = "fr" | "en";
export type { Messages };

const dictionaries: Record<Language, Messages> = { fr, en };

export function messages(lang: Language): Messages {
  return dictionaries[lang];
}

/**
 * @deprecated Ancienne API des écrans actuels (`ProductListScreen`, `ProductDetailScreen`). Retirée à
 * l'étape 5 de #156, avec ces écrans. Les nouveaux écrans utilisent `messages()`.
 */
const texts = {
  fr: {
    title: "Catalogue",
    all: "Tout",
    loading: "Chargement des produits…",
    error: "Impossible de charger le catalogue.",
    network_error:
      "Impossible de joindre le serveur. Vérifiez votre connexion.",
    retry: "Réessayer",
    empty: "Aucun produit dans cette catégorie.",
    count: (n: number) => (n > 1 ? `${n} produits` : `${n} produit`),
    more: "Charger plus",
  },
  en: {
    title: "Catalogue",
    all: "All",
    loading: "Loading products…",
    error: "Unable to load the catalogue.",
    network_error: "Cannot reach the server. Check your connection.",
    retry: "Try again",
    empty: "No products in this category.",
    count: (n: number) => (n === 1 ? "1 product" : `${n} products`),
    more: "Load more",
  },
} as const;

export type Texts = (typeof texts)[Language];

/** @deprecated Voir `texts` ci-dessus. */
export function getTexts(lang: Language): Texts {
  return texts[lang];
}

export function deviceLanguage(): Language {
  try {
    return Intl.DateTimeFormat()
      .resolvedOptions()
      .locale.toLowerCase()
      .startsWith("en")
      ? "en"
      : "fr";
  } catch {
    return "fr";
  }
}

function locale(lang: Language): string {
  return lang === "en" ? "en-CA" : "fr-CA";
}

export function formatPrice(cents: number, lang: Language): string {
  return new Intl.NumberFormat(locale(lang), {
    style: "currency",
    currency: "CAD",
  }).format(cents / 100);
}

/** « 9 h 12 » en français (Office québécois de la langue française), « 9:12 a.m. » en anglais. */
export function formatTime(iso: string, lang: Language): string {
  const date = new Date(iso);
  if (lang === "fr") {
    const minutes = String(date.getMinutes()).padStart(2, "0");
    return `${date.getHours()} h ${minutes}`;
  }
  return date.toLocaleTimeString("en-CA", {
    hour: "numeric",
    minute: "2-digit",
  });
}

function sameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/** « 08:00 » → « 8 h » (OQLF) ou « 8 a.m. »; « 21:30 » → « 21 h 30 » ou « 9:30 p.m. ». */
export function formatHour(hhmm: string, lang: Language): string {
  const [h = "0", m = "00"] = hhmm.split(":");
  const hours = Number(h);
  if (lang === "fr") return m === "00" ? `${hours} h` : `${hours} h ${m}`;
  const suffix = hours < 12 ? "a.m." : "p.m.";
  const twelve = hours % 12 === 0 ? 12 : hours % 12;
  return m === "00" ? `${twelve} ${suffix}` : `${twelve}:${m} ${suffix}`;
}

/** Date courte : « Aujourd'hui », « Hier » ou « 4 déc. 2026 ». */
export function formatDay(
  iso: string,
  lang: Language,
  now = new Date(),
): string {
  const date = new Date(iso);
  const t = messages(lang).orders;
  if (sameDay(date, now)) return t.today;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(date, yesterday)) return t.yesterday;
  return date.toLocaleDateString(locale(lang), {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function formatDateTime(
  iso: string,
  lang: Language,
  now = new Date(),
): string {
  return `${formatDay(iso, lang, now)} · ${formatTime(iso, lang)}`;
}

/** Champ bilingue d'un objet de l'API : `name_fr` / `name_en`, avec repli sur le français. */
export function localized(item: object, field: string, lang: Language): string {
  const record = item as Record<string, unknown>;
  const value = record[`${field}_${lang}`] ?? record[`${field}_fr`];
  return typeof value === "string" ? value : "";
}
