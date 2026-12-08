import { en } from "../i18n/en";
import { fr } from "../i18n/fr";
import {
  formatDay,
  formatHour,
  formatPrice,
  formatTime,
  localized,
} from "../i18n";
import { hoursToday, type Store } from "../api/catalog";
import { shortStoreName } from "../api/commerce";

function shape(value: unknown): unknown {
  if (typeof value === "function") return "function";
  if (Array.isArray(value)) return `array(${value.length})`;
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, shape((value as Record<string, unknown>)[key])]),
    );
  }
  return typeof value;
}

describe("textes FR/EN (ENF-10)", () => {
  it("ont exactement les mêmes clés dans les deux langues", () => {
    expect(shape(en)).toEqual(shape(fr));
  });

  it("n'ont aucun texte vide", () => {
    const empty: string[] = [];
    const walk = (value: unknown, path: string) => {
      if (typeof value === "string" && !value.trim()) empty.push(path);
      else if (value && typeof value === "object")
        for (const [k, v] of Object.entries(value)) walk(v, `${path}.${k}`);
    };
    walk(fr, "fr");
    walk(en, "en");
    expect(empty).toEqual([]);
  });
});

describe("formats québécois", () => {
  it("affiche les prix en dollars canadiens", () => {
    expect(formatPrice(3999, "fr").replace(/\s/g, " ")).toBe("39,99 $");
    expect(formatPrice(3999, "en")).toBe("$39.99");
  });

  it("écrit les heures à la française (« 9 h 12 ») ou à l'anglaise", () => {
    expect(formatHour("08:00", "fr")).toBe("8 h");
    expect(formatHour("21:30", "fr")).toBe("21 h 30");
    expect(formatHour("08:00", "en")).toBe("8 a.m.");
    expect(formatHour("21:30", "en")).toBe("9:30 p.m.");
    expect(formatTime(new Date(2026, 11, 7, 9, 5).toISOString(), "fr")).toBe(
      "9 h 05",
    );
  });

  it("dit « Aujourd'hui » et « Hier »", () => {
    const now = new Date(2026, 11, 7, 15, 0);
    expect(
      formatDay(new Date(2026, 11, 7, 9, 0).toISOString(), "fr", now),
    ).toBe("Aujourd’hui");
    expect(
      formatDay(new Date(2026, 11, 6, 9, 0).toISOString(), "en", now),
    ).toBe("Yesterday");
  });

  it("choisit le champ de la langue, avec repli sur le français", () => {
    expect(
      localized({ name_fr: "Perceuse", name_en: "Drill" }, "name", "en"),
    ).toBe("Drill");
    expect(localized({ name_fr: "Perceuse" }, "name", "en")).toBe("Perceuse");
  });
});

describe("magasins", () => {
  it("abrège le nom du magasin", () => {
    expect(shortStoreName("Quincaillerie Laurentienne — Saint-Jérôme")).toBe(
      "Saint-Jérôme",
    );
    expect(shortStoreName("Saint-Jérôme")).toBe("Saint-Jérôme");
  });

  it("donne les heures du jour ou null si fermé", () => {
    const store: Store = {
      id: "s1",
      name: "QL — Saint-Jérôme",
      address: "",
      phone: null,
      opening_hours: { mon: ["08:00", "21:00"], sun: [] },
    };
    expect(hoursToday(store, new Date(2026, 11, 7))).toEqual([
      "08:00",
      "21:00",
    ]); // lundi
    expect(hoursToday(store, new Date(2026, 11, 6))).toBeNull(); // dimanche
  });
});
