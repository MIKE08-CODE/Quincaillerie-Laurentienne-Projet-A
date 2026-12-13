/**
 * Navigation de l'application : quatre onglets, chacun avec son propre historique, et des écrans
 * plein écran (connexion, code QR, paiement, choix du magasin) posés par-dessus.
 * Le bouton Retour d'Android remonte l'historique avant de quitter l'application.
 */
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { BackHandler } from "react-native";

import type { ProductSort } from "../api/catalog";

export type Tab = "home" | "cart" | "orders" | "advisor";

export type Route =
  | { name: "home" }
  | { name: "catalog"; categoryId: string | null; sort?: ProductSort }
  | { name: "search"; query?: string }
  | { name: "product"; id: string }
  | { name: "cart" }
  | { name: "orders" }
  | { name: "order"; id: string }
  | { name: "advisor" }
  | { name: "profile" };

/** Pourquoi la connexion est demandée : le texte d'accueil l'explique au client. */
export type AuthReason = "account" | "checkout" | "orders";

export type Overlay =
  | { name: "auth"; mode: "signIn" | "register"; reason?: AuthReason }
  | { name: "forgot"; email?: string }
  | { name: "pickup"; orderId: string }
  | { name: "stores" }
  | { name: "checkout" };

const ROOTS: Record<Tab, Route> = {
  home: { name: "home" },
  cart: { name: "cart" },
  orders: { name: "orders" },
  advisor: { name: "advisor" },
};

type Nav = {
  tab: Tab;
  route: Route;
  /** Historique de l'onglet actif : les écrans précédents restent montés (défilement conservé). */
  stack: Route[];
  depth: number;
  overlay: Overlay | null;
  switchTab: (tab: Tab) => void;
  push: (route: Route) => void;
  back: () => boolean;
  /** Remplace l'historique d'un onglet et l'affiche (p. ex. après un paiement). */
  reset: (tab: Tab, routes?: Route[]) => void;
  open: (overlay: Overlay) => void;
  close: () => void;
  /**
   * Permet à un écran à étapes de traiter « Retour » lui-même (revenir à l'étape précédente)
   * avant de fermer l'écran. Le gestionnaire renvoie `true` s'il a traité l'appui.
   */
  setBackInterceptor: (handler: (() => boolean) | null) => void;
};

const NavContext = createContext<Nav | null>(null);

export function useNav(): Nav {
  const value = useContext(NavContext);
  if (!value)
    throw new Error("useNav doit être utilisé dans <NavigationProvider>");
  return value;
}

export function NavigationProvider({ children }: { children: ReactNode }) {
  const [tab, setTab] = useState<Tab>("home");
  const [stacks, setStacks] = useState<Record<Tab, Route[]>>({
    home: [ROOTS.home],
    cart: [ROOTS.cart],
    orders: [ROOTS.orders],
    advisor: [ROOTS.advisor],
  });
  const [overlays, setOverlays] = useState<Overlay[]>([]);

  const switchTab = useCallback(
    (next: Tab) => {
      // Toucher l'onglet actif ramène à sa racine, comme dans les applications natives.
      if (next === tab) setStacks((s) => ({ ...s, [next]: [ROOTS[next]] }));
      setTab(next);
      setOverlays([]);
    },
    [tab],
  );

  const push = useCallback(
    (route: Route) => {
      setOverlays([]);
      setStacks((s) => ({ ...s, [tab]: [...s[tab], route] }));
    },
    [tab],
  );

  const interceptor = useRef<(() => boolean) | null>(null);
  const setBackInterceptor = useCallback((handler: (() => boolean) | null) => {
    interceptor.current = handler;
  }, []);

  const back = useCallback((): boolean => {
    if (interceptor.current?.()) return true;
    if (overlays.length) {
      setOverlays((o) => o.slice(0, -1));
      return true;
    }
    if (stacks[tab].length > 1) {
      setStacks((s) => ({ ...s, [tab]: s[tab].slice(0, -1) }));
      return true;
    }
    if (tab !== "home") {
      setTab("home");
      return true;
    }
    return false;
  }, [overlays.length, stacks, tab]);

  const reset = useCallback((next: Tab, routes: Route[] = []) => {
    setStacks((s) => ({ ...s, [next]: [ROOTS[next], ...routes] }));
    setTab(next);
    setOverlays([]);
  }, []);

  const open = useCallback(
    (overlay: Overlay) => setOverlays((o) => [...o, overlay]),
    [],
  );
  const close = useCallback(() => setOverlays((o) => o.slice(0, -1)), []);

  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      back,
    );
    return () => subscription.remove();
  }, [back]);

  const stack = stacks[tab];
  const value = useMemo<Nav>(
    () => ({
      tab,
      route: stack[stack.length - 1] as Route,
      stack,
      depth: stack.length,
      overlay: overlays[overlays.length - 1] ?? null,
      switchTab,
      push,
      back,
      reset,
      open,
      close,
      setBackInterceptor,
    }),
    [
      tab,
      stack,
      overlays,
      switchTab,
      push,
      back,
      reset,
      open,
      close,
      setBackInterceptor,
    ],
  );

  return <NavContext.Provider value={value}>{children}</NavContext.Provider>;
}
