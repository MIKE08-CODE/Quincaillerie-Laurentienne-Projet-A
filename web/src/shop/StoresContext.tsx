import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";

import { catalogApi, type Store } from "../api/catalog";
import { type ApiState, useApi } from "../hooks/useApi";

/**
 * Magasins (GET /stores, chargé une fois) et magasin préféré du visiteur.
 * Le choix est mémorisé sur l'appareil (aucun renseignement personnel) : il sert de magasin
 * de cueillette par défaut et à afficher les heures d'ouverture dans l'accueil.
 */
const STORAGE_KEY = "ql.store";

interface StoresState {
  stores: ApiState<Store[]>;
  list: Store[];
  preferredId: string | null;
  setPreferred: (id: string) => void;
  find: (id: string | null | undefined) => Store | undefined;
}

const StoresContext = createContext<StoresState | null>(null);

function readPreferred(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export function StoresProvider({ children }: { children: ReactNode }) {
  const stores = useApi((signal) => catalogApi.stores(signal), []);
  const [preferred, setPreferredState] = useState<string | null>(readPreferred);

  const setPreferred = useCallback((id: string) => {
    setPreferredState(id);
    try {
      window.localStorage.setItem(STORAGE_KEY, id);
    } catch {
      // préférence non mémorisée : sans conséquence
    }
  }, []);

  const value = useMemo<StoresState>(() => {
    const list =
      stores.status === "success" && Array.isArray(stores.data)
        ? stores.data
        : [];
    // Un identifiant mémorisé qui n'existe plus est ignoré; sinon, premier magasin par défaut.
    const known = list.some((s) => s.id === preferred);
    const preferredId = known ? preferred : (list[0]?.id ?? preferred);
    return {
      stores,
      list,
      preferredId,
      setPreferred,
      find: (id) => list.find((s) => s.id === id),
    };
  }, [stores, preferred, setPreferred]);

  return (
    <StoresContext.Provider value={value}>{children}</StoresContext.Provider>
  );
}

export function useStores(): StoresState {
  const context = useContext(StoresContext);
  if (!context)
    throw new Error("useStores doit être utilisé dans <StoresProvider>");
  return context;
}

const DAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
export type DayKey = (typeof DAY_KEYS)[number];

/** Jour et heure actuels au Québec (les magasins sont tous dans le fuseau de Montréal). */
export function nowInStoreZone(date = new Date()): {
  day: DayKey;
  time: string;
} {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const weekday = get("weekday").toLowerCase().slice(0, 3);
  const day = (DAY_KEYS as readonly string[]).includes(weekday)
    ? (weekday as DayKey)
    : "mon";
  return { day, time: `${get("hour")}:${get("minute")}` };
}

export type OpenState =
  | { open: true; closes: string }
  | { open: false; opens: string | null; day: DayKey | null };

/** Ouvert maintenant? Sinon, prochaine ouverture (aujourd'hui plus tard ou un jour suivant). */
export function openState(store: Store, date = new Date()): OpenState {
  const hours = store.opening_hours ?? {};
  const { day, time } = nowInStoreZone(date);
  const today = hours[day];
  if (today && time >= today[0] && time < today[1]) {
    return { open: true, closes: today[1] };
  }
  if (today && time < today[0])
    return { open: false, opens: today[0], day: null };
  const start = DAY_KEYS.indexOf(day);
  for (let i = 1; i <= 7; i += 1) {
    const next = DAY_KEYS[(start + i) % 7] ?? "mon";
    const slot = hours[next];
    if (slot) return { open: false, opens: slot[0], day: next };
  }
  return { open: false, opens: null, day: null };
}

/** Nom court d'un magasin : « Quincaillerie Laurentienne — Saint-Jérôme » → « Saint-Jérôme ». */
export function shortStoreName(name: string): string {
  const parts = name.split(/\s+[—–-]\s+/);
  return parts.length > 1 ? (parts[parts.length - 1] ?? name) : name;
}
