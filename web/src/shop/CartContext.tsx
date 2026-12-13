import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

import { type Cart, type CartItem, cartApi } from "../api/cart";
import { useAuth } from "../auth/AuthContext";
import { saveGuestCart, useGuestCart } from "../pages/cart/guestCart";
import { useStores } from "./StoresContext";

/**
 * Panier unique pour tout le site (en-tête, tiroir, fiche produit, page panier, paiement).
 *
 * - Client connecté : panier serveur (A-ORD-01), les montants viennent de l'API.
 * - Visiteur (et personnel) : panier invité sur l'appareil, fusionné à la connexion par AuthContext.
 * - Limites RA-A-07 : 20 unités par produit, 50 lignes au plus.
 */
export const MAX_PER_PRODUCT = 20;
const MAX_LINES = 50;

export interface CartLine {
  key: string;
  itemId: string | null;
  productId: string;
  nameFr: string;
  nameEn: string;
  quantity: number;
  lineTotalCents: number;
  unavailable: CartItem["unavailable_reason"];
}

export interface AddableProduct {
  id: string;
  name_fr: string;
  name_en: string;
  price_cents: number;
}

export type CartProblem = "limit" | "error" | null;

interface CartState {
  mode: "checking" | "guest" | "client";
  status: "loading" | "ready" | "error";
  lines: CartLine[];
  count: number;
  subtotalCents: number;
  storeId: string | null;
  hasUnavailable: boolean;
  busy: boolean;
  problem: CartProblem;
  add: (product: AddableProduct, quantity?: number) => Promise<boolean>;
  setQuantity: (line: CartLine, quantity: number) => Promise<void>;
  remove: (line: CartLine) => Promise<void>;
  /** Change le magasin; renvoie `true` si des articles du panier n'y sont pas offerts (client connecté). */
  setStore: (storeId: string) => Promise<boolean | null>;
  reload: () => void;
  quantityOf: (productId: string) => number;
  drawerOpen: boolean;
  openDrawer: () => void;
  closeDrawer: () => void;
}

const CartContext = createContext<CartState | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const { token, user, ready } = useAuth();
  const { preferredId, setPreferred } = useStores();
  const guest = useGuestCart();
  const clientToken = user?.role === "client" ? token : null;

  const [server, setServer] = useState<{ token: string; cart: Cart } | null>(
    null,
  );
  const [loadError, setLoadError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<CartProblem>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    if (!clientToken) return;
    let cancelled = false;
    cartApi.get(clientToken).then(
      (cart) => {
        if (cancelled) return;
        setServer({ token: clientToken, cart });
        setLoadError(null);
      },
      () => {
        if (!cancelled) setLoadError(clientToken);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [clientToken, revision]);

  const serverCart =
    clientToken && server?.token === clientToken ? server.cart : null;

  const lines = useMemo<CartLine[]>(() => {
    if (clientToken) {
      return (serverCart?.items ?? []).map((item) => ({
        key: item.id,
        itemId: item.id,
        productId: item.product_id,
        nameFr: item.name_fr,
        nameEn: item.name_en,
        quantity: item.quantity,
        lineTotalCents: item.line_total_cents,
        unavailable: item.unavailable_reason,
      }));
    }
    return guest.items.map((item) => ({
      key: item.product_id,
      itemId: null,
      productId: item.product_id,
      nameFr: item.name_fr,
      nameEn: item.name_en,
      quantity: item.quantity,
      lineTotalCents: item.unit_price_cents * item.quantity,
      unavailable: null,
    }));
  }, [clientToken, serverCart, guest.items]);

  const storeId = clientToken
    ? (serverCart?.store_id ?? null)
    : (guest.store_id ?? preferredId);

  /** Exécute une modification du panier serveur et garde la réponse de l'API comme seule vérité. */
  const mutate = useCallback(
    async (update: (accessToken: string) => Promise<Cart>) => {
      if (!clientToken) return;
      setBusy(true);
      setProblem(null);
      try {
        setServer({ token: clientToken, cart: await update(clientToken) });
      } catch {
        setProblem("error");
      } finally {
        setBusy(false);
        setRevision((n) => n + 1);
      }
    },
    [clientToken],
  );

  const add = useCallback(
    async (product: AddableProduct, quantity = 1) => {
      setProblem(null);
      const wanted = Math.max(1, Math.min(MAX_PER_PRODUCT, quantity));
      if (clientToken) {
        setBusy(true);
        try {
          let cart = serverCart;
          if (!cart?.store_id && preferredId) {
            cart = await cartApi.store(clientToken, preferredId);
          }
          const existing = cart?.items.find((i) => i.product_id === product.id);
          if ((existing?.quantity ?? 0) + wanted > MAX_PER_PRODUCT) {
            setProblem("limit");
            return false;
          }
          cart = await cartApi.add(clientToken, product.id);
          if (wanted > 1) {
            const line = cart.items.find((i) => i.product_id === product.id);
            if (line) {
              cart = await cartApi.quantity(
                clientToken,
                line.id,
                Math.min(MAX_PER_PRODUCT, line.quantity + wanted - 1),
              );
            }
          }
          setServer({ token: clientToken, cart });
          return true;
        } catch {
          setProblem("error");
          return false;
        } finally {
          setBusy(false);
          setRevision((n) => n + 1);
        }
      }
      const index = guest.items.findIndex((i) => i.product_id === product.id);
      const current = guest.items[index];
      const next = (current?.quantity ?? 0) + wanted;
      if (
        next > MAX_PER_PRODUCT ||
        (!current && guest.items.length >= MAX_LINES)
      ) {
        setProblem("limit");
        return false;
      }
      const item = {
        product_id: product.id,
        name_fr: product.name_fr,
        name_en: product.name_en,
        unit_price_cents: product.price_cents,
        quantity: next,
      };
      saveGuestCart({
        store_id: guest.store_id ?? preferredId,
        items:
          index < 0
            ? [...guest.items, item]
            : guest.items.map((value, i) => (i === index ? item : value)),
      });
      return true;
    },
    [clientToken, serverCart, preferredId, guest],
  );

  const setQuantity = useCallback(
    async (line: CartLine, quantity: number) => {
      const value = Math.max(1, Math.min(MAX_PER_PRODUCT, quantity));
      if (clientToken && line.itemId) {
        const itemId = line.itemId;
        await mutate((t) => cartApi.quantity(t, itemId, value));
        return;
      }
      saveGuestCart({
        ...guest,
        items: guest.items.map((i) =>
          i.product_id === line.productId ? { ...i, quantity: value } : i,
        ),
      });
    },
    [clientToken, mutate, guest],
  );

  const remove = useCallback(
    async (line: CartLine) => {
      if (clientToken && line.itemId) {
        const itemId = line.itemId;
        await mutate((t) => cartApi.remove(t, itemId));
        return;
      }
      saveGuestCart({
        ...guest,
        items: guest.items.filter((i) => i.product_id !== line.productId),
      });
    },
    [clientToken, mutate, guest],
  );

  const setStore = useCallback(
    async (id: string): Promise<boolean | null> => {
      setPreferred(id);
      if (clientToken) {
        let unavailable: boolean | null = null;
        await mutate(async (t) => {
          const updated = await cartApi.store(t, id);
          unavailable = updated.has_unavailable_items;
          return updated;
        });
        return unavailable;
      }
      saveGuestCart({ ...guest, store_id: id });
      return null;
    },
    [clientToken, mutate, guest, setPreferred],
  );

  const reload = useCallback(() => setRevision((n) => n + 1), []);
  const openDrawer = useCallback(() => setDrawerOpen(true), []);
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);

  const value = useMemo<CartState>(() => {
    const mode = !ready ? "checking" : clientToken ? "client" : "guest";
    const status =
      mode === "checking"
        ? "loading"
        : mode === "client"
          ? loadError === clientToken
            ? "error"
            : serverCart
              ? "ready"
              : "loading"
          : "ready";
    return {
      mode,
      status,
      lines,
      count: lines.reduce((sum, l) => sum + l.quantity, 0),
      subtotalCents: serverCart
        ? serverCart.subtotal_cents
        : lines.reduce((sum, l) => sum + l.lineTotalCents, 0),
      storeId,
      hasUnavailable: serverCart?.has_unavailable_items ?? false,
      busy,
      problem,
      add,
      setQuantity,
      remove,
      setStore,
      reload,
      quantityOf: (productId) =>
        lines.find((l) => l.productId === productId)?.quantity ?? 0,
      drawerOpen,
      openDrawer,
      closeDrawer,
    };
  }, [
    ready,
    clientToken,
    loadError,
    serverCart,
    lines,
    storeId,
    busy,
    problem,
    add,
    setQuantity,
    remove,
    setStore,
    reload,
    drawerOpen,
    openDrawer,
    closeDrawer,
  ]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartState {
  const context = useContext(CartContext);
  if (!context)
    throw new Error("useCart doit être utilisé dans <CartProvider>");
  return context;
}

/** Estimation TPS/TVQ pour l'aperçu du panier; le montant facturé est toujours celui de l'API. */
export function estimateTaxes(subtotalCents: number) {
  const gst = Math.round(subtotalCents * 0.05);
  const qst = Math.round(subtotalCents * 0.09975);
  return { gst, qst, total: subtotalCents + gst + qst };
}
