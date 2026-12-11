/**
 * État partagé de l'application : langue, session client, magasin de cueillette, panier, code QR
 * mis en cache hors ligne et message éphémère (« Ajouté au panier »).
 */
import * as SecureStore from "expo-secure-store";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";

import type { ProductSummary, Store } from "../api/catalog";
import { catalogApi } from "../api/catalog";
import { ApiError } from "../api/client";
import {
  type Cart,
  commerce,
  MAX_CART_LINES,
  MAX_ITEM_QUANTITY,
  type Pickup,
  shortStoreName,
} from "../api/commerce";
import { nativeSession, type User } from "../api/session";
import { type Language, type Messages, messages } from "../i18n";

const LANGUAGE_KEY = "ql-language";
const STORE_KEY = "ql-store";
const PICKUP_KEY = "ql-last-pickup";

/** Ligne de panier commune au panier invité (local) et au panier du compte (API). */
export type CartLine = {
  key: string;
  productId: string;
  name_fr: string;
  name_en: string;
  imageUrl: string | null;
  unitPriceCents: number;
  quantity: number;
  lineTotalCents: number;
  available: boolean;
};

type GuestLine = { product: ProductSummary; quantity: number };
export type CachedPickup = Pickup & {
  ownerId: string;
  number: string;
  storeName: string;
  lastName: string;
  itemCount: number;
};

/** Message éphémère; `cartLink` ajoute le raccourci « Voir le panier » après un ajout. */
type Toast = {
  id: number;
  text: string;
  tone: "success" | "danger";
  cartLink?: boolean;
};

type AppState = {
  lang: Language;
  t: Messages;
  setLanguage: (lang: Language) => void;

  user: User | null;
  sessionReady: boolean;
  signIn: (user: User) => Promise<void>;
  signOut: () => Promise<void>;
  setUser: (user: User) => void;

  stores: Store[] | null;
  storesError: boolean;
  reloadStores: () => void;
  storeId: string | null;
  store: Store | null;
  storeLabel: string;
  selectStore: (id: string) => Promise<void>;

  cartLines: CartLine[];
  cartCount: number;
  subtotalCents: number;
  hasUnavailable: boolean;
  cartLoading: boolean;
  cartError: ApiError | null;
  refreshCart: () => Promise<void>;
  addToCart: (product: ProductSummary) => Promise<boolean>;
  setQuantity: (line: CartLine, quantity: number) => Promise<void>;
  removeLine: (line: CartLine) => Promise<void>;
  cartVersion: number;

  pickupCache: CachedPickup | null;
  savePickup: (pickup: CachedPickup) => Promise<void>;

  toast: Toast | null;
  notify: (text: string, tone?: Toast["tone"], cartLink?: boolean) => void;
};

const AppContext = createContext<AppState | null>(null);

export function useApp(): AppState {
  const value = useContext(AppContext);
  if (!value) throw new Error("useApp doit être utilisé dans <AppProvider>");
  return value;
}

/** Message lisible pour une erreur de l'API (réseau, limite de requêtes, sinon générique). */
export function apiErrorText(
  t: Messages,
  error: unknown,
  fallback?: string,
): string {
  if (error instanceof ApiError) {
    if (error.status === 0) return t.common.networkError;
    if (error.status === 429) return t.common.rateLimited;
  }
  return fallback ?? t.common.genericError;
}

async function secureGet(key: string): Promise<string | null> {
  try {
    if (!(await SecureStore.isAvailableAsync())) return null;
    return await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

async function secureSet(key: string, value: string): Promise<void> {
  try {
    await SecureStore.setItemAsync(key, value, {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
  } catch {
    // stockage indisponible : la valeur reste en mémoire pour cette session
  }
}

function fromServer(cart: Cart): CartLine[] {
  return cart.items.map((item) => ({
    key: item.id,
    productId: item.product_id,
    name_fr: item.name_fr,
    name_en: item.name_en,
    imageUrl: item.main_image_url,
    unitPriceCents: item.unit_price_cents,
    quantity: item.quantity,
    lineTotalCents: item.line_total_cents,
    available: item.is_available,
  }));
}

function fromGuest(lines: GuestLine[]): CartLine[] {
  return lines.map(({ product, quantity }) => ({
    key: product.id,
    productId: product.id,
    name_fr: product.name_fr,
    name_en: product.name_en,
    imageUrl: product.main_image_url,
    unitPriceCents: product.price_cents,
    quantity,
    lineTotalCents: product.price_cents * quantity,
    available: true,
  }));
}

export function AppProvider({
  initialLanguage,
  children,
}: {
  initialLanguage: Language;
  children: ReactNode;
}) {
  const [lang, setLang] = useState<Language>(initialLanguage);
  const t = messages(lang);

  const [user, setUserState] = useState<User | null>(null);
  const [sessionReady, setSessionReady] = useState(false);

  const [stores, setStores] = useState<Store[] | null>(null);
  const [storesError, setStoresError] = useState(false);
  const [storesKey, setStoresKey] = useState(0);
  const [storeId, setStoreId] = useState<string | null>(null);

  const [serverCart, setServerCart] = useState<Cart | null>(null);
  const [guestLines, setGuestLines] = useState<GuestLine[]>([]);
  const [cartLoading, setCartLoading] = useState(false);
  const [cartError, setCartError] = useState<ApiError | null>(null);
  const [cartVersion, setCartVersion] = useState(0);

  const [pickupCache, setPickupCache] = useState<CachedPickup | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saving = useRef(Promise.resolve());

  const notify = useCallback(
    (text: string, tone: Toast["tone"] = "success", cartLink = false) => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
      setToast({ id: Date.now(), text, tone, cartLink });
      toastTimer.current = setTimeout(
        () => setToast(null),
        cartLink ? 3600 : 2600,
      );
    },
    [],
  );

  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    [],
  );

  const setLanguage = useCallback((next: Language) => {
    setLang(next);
    saving.current = saving.current.then(() => secureSet(LANGUAGE_KEY, next));
  }, []);

  // Chaque réponse du panier porte un numéro : une réponse plus ancienne que la dernière appliquée
  // (p. ex. un GET /cart parti avant la fusion) est ignorée au lieu d'écraser le panier à jour.
  const cartSeq = useRef(0);
  const applyCart = useCallback((cart: Cart) => {
    cartSeq.current += 1;
    setServerCart(cart);
    setCartError(null);
    setCartVersion((v) => v + 1);
    if (cart.store_id) setStoreId(cart.store_id);
  }, []);

  // Démarrage : session, magasin et code QR conservés sur l'appareil.
  useEffect(() => {
    let active = true;
    void (async () => {
      const [savedStore, savedPickup] = await Promise.all([
        secureGet(STORE_KEY),
        secureGet(PICKUP_KEY),
      ]);
      if (!active) return;
      if (savedStore) setStoreId(savedStore);
      let restored: User | null = null;
      let offline = false;
      try {
        restored = await nativeSession.restore();
      } catch (error) {
        // Sans réseau, la session ne peut pas être vérifiée, mais le jeton est toujours sur
        // l'appareil : le code QR déjà chargé reste affichable (exigence « QR hors ligne »).
        offline = error instanceof ApiError && error.status === 0;
      }
      if (!active) return;
      if (savedPickup) {
        try {
          const cached = JSON.parse(savedPickup) as CachedPickup;
          if (offline || (restored && cached.ownerId === restored.id))
            setPickupCache(cached);
        } catch {
          // valeur illisible : ignorée
        }
      }
      setUserState(restored);
      setSessionReady(true);
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    setStoresError(false);
    catalogApi.stores().then(
      (list) => active && setStores(list),
      () => active && setStoresError(true),
    );
    return () => {
      active = false;
    };
  }, [storesKey]);

  const refreshCart = useCallback(async () => {
    if (!user) return;
    setCartLoading(true);
    const seq = cartSeq.current;
    try {
      const cart = await commerce.cart();
      if (seq === cartSeq.current) applyCart(cart);
    } catch (error) {
      if (seq === cartSeq.current)
        setCartError(
          error instanceof ApiError
            ? error
            : new ApiError(0, "network_error", ""),
        );
    } finally {
      setCartLoading(false);
    }
  }, [user, applyCart]);

  useEffect(() => {
    if (user) void refreshCart();
    else setServerCart(null);
  }, [user, refreshCart]);

  const signIn = useCallback(
    async (next: User) => {
      if (pickupCache && pickupCache.ownerId !== next.id) {
        setPickupCache(null);
        await SecureStore.deleteItemAsync(PICKUP_KEY).catch(() => undefined);
      }
      if (next.language !== lang) setLanguage(next.language);
      // Fusion du panier invité dans le panier du compte (A-ORD-01), avant d'afficher la session :
      // le panier du compte est ensuite relu une fois la fusion terminée.
      if (guestLines.length || storeId) {
        try {
          const merged = await commerce.merge(
            storeId,
            guestLines.map(({ product, quantity }) => ({
              product_id: product.id,
              quantity,
            })),
          );
          applyCart(merged);
          const ignored = new Set(
            merged.ignored_items.map(({ product_id }) => product_id),
          );
          setGuestLines([]);
          if (ignored.size)
            notify(messages(next.language).cart.mergedPartly, "danger");
        } catch {
          // le panier invité reste affiché; il sera fusionné à la prochaine connexion
        }
      }
      setUserState(next);
    },
    [pickupCache, lang, setLanguage, guestLines, storeId, applyCart, notify],
  );

  const signOut = useCallback(async () => {
    await nativeSession.logout().catch(() => undefined);
    setUserState(null);
    setServerCart(null);
    setPickupCache(null);
    await SecureStore.deleteItemAsync(PICKUP_KEY).catch(() => undefined);
  }, []);

  const selectStore = useCallback(
    async (id: string) => {
      setStoreId(id);
      saving.current = saving.current.then(() => secureSet(STORE_KEY, id));
      if (user) applyCart(await commerce.store(id));
    },
    [user, applyCart],
  );

  const addToCart = useCallback(
    async (product: ProductSummary): Promise<boolean> => {
      const name = lang === "en" ? product.name_en : product.name_fr;
      if (user) {
        const line = serverCart?.items.find(
          (item) => item.product_id === product.id,
        );
        if (line && line.quantity >= MAX_ITEM_QUANTITY) {
          notify(t.cart.limit, "danger");
          return false;
        }
        if (!line && (serverCart?.items.length ?? 0) >= MAX_CART_LINES) {
          notify(t.cart.full, "danger");
          return false;
        }
        try {
          applyCart(await commerce.add(product.id));
          notify(`${t.product.added} · ${name}`, "success", true);
          return true;
        } catch (error) {
          notify(apiErrorText(t, error), "danger");
          return false;
        }
      }
      const existing = guestLines.find(
        (line) => line.product.id === product.id,
      );
      if (existing && existing.quantity >= MAX_ITEM_QUANTITY) {
        notify(t.cart.limit, "danger");
        return false;
      }
      if (!existing && guestLines.length >= MAX_CART_LINES) {
        notify(t.cart.full, "danger");
        return false;
      }
      setGuestLines((lines) =>
        existing
          ? lines.map((line) =>
              line.product.id === product.id
                ? { ...line, quantity: line.quantity + 1 }
                : line,
            )
          : [...lines, { product, quantity: 1 }],
      );
      setCartVersion((v) => v + 1);
      notify(`${t.product.added} · ${name}`, "success", true);
      return true;
    },
    [user, serverCart, guestLines, lang, t, notify, applyCart],
  );

  const setQuantity = useCallback(
    async (line: CartLine, quantity: number) => {
      const next = Math.min(MAX_ITEM_QUANTITY, Math.max(1, quantity));
      if (user) {
        try {
          applyCart(await commerce.quantity(line.key, next));
        } catch (error) {
          notify(apiErrorText(t, error), "danger");
        }
        return;
      }
      setGuestLines((lines) =>
        lines.map((g) =>
          g.product.id === line.productId ? { ...g, quantity: next } : g,
        ),
      );
      setCartVersion((v) => v + 1);
    },
    [user, t, notify, applyCart],
  );

  const removeLine = useCallback(
    async (line: CartLine) => {
      if (user) {
        try {
          applyCart(await commerce.remove(line.key));
        } catch (error) {
          notify(apiErrorText(t, error), "danger");
        }
        return;
      }
      setGuestLines((lines) =>
        lines.filter((g) => g.product.id !== line.productId),
      );
      setCartVersion((v) => v + 1);
    },
    [user, t, notify, applyCart],
  );

  const savePickup = useCallback(async (pickup: CachedPickup) => {
    setPickupCache(pickup);
    await secureSet(PICKUP_KEY, JSON.stringify(pickup));
  }, []);

  const store = stores?.find((s) => s.id === storeId) ?? null;
  const cartLines = user
    ? serverCart
      ? fromServer(serverCart)
      : []
    : fromGuest(guestLines);

  const value: AppState = {
    lang,
    t,
    setLanguage,
    user,
    sessionReady,
    signIn,
    signOut,
    setUser: setUserState,
    stores,
    storesError,
    reloadStores: () => setStoresKey((k) => k + 1),
    storeId,
    store,
    storeLabel: shortStoreName(store?.name ?? serverCart?.store_name),
    selectStore,
    cartLines,
    cartCount: cartLines.reduce((sum, line) => sum + line.quantity, 0),
    subtotalCents: cartLines.reduce(
      (sum, line) => sum + line.lineTotalCents,
      0,
    ),
    hasUnavailable: user ? !!serverCart?.has_unavailable_items : false,
    cartLoading,
    cartError,
    refreshCart,
    addToCart,
    setQuantity,
    removeLine,
    cartVersion,
    pickupCache,
    savePickup,
    toast,
    notify,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export { LANGUAGE_KEY };
