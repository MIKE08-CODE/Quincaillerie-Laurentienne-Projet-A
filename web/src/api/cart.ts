import { getJsonAuth, sendJson } from "./client";

export interface CartItem {
  id: string;
  product_id: string;
  name_fr: string;
  name_en: string;
  quantity: number;
  line_total_cents: number;
  unavailable_reason:
    "no_store_selected" | "insufficient_stock" | "product_inactive" | null;
}

export interface Cart {
  store_id: string | null;
  items: CartItem[];
  subtotal_cents: number;
  has_unavailable_items: boolean;
}

export interface Checkout {
  order_id: string;
  number: string;
  subtotal_cents: number;
  discount_cents: number;
  gst_cents: number;
  qst_cents: number;
  total_cents: number;
  publishable_key: string;
  client_secret: string;
  store_id?: string;
  store_name?: string;
  /** Fin de la réservation du stock (15 minutes), ISO 8601. */
  expires_at?: string;
}

export const cartApi = {
  merge: (
    token: string,
    cart: {
      store_id: string | null;
      items: { product_id: string; quantity: number }[];
    },
  ) =>
    sendJson<Cart & { ignored_items: { product_id: string }[] }>(
      "/cart/merge",
      cart,
      { token },
    ),
  get: (token: string) => getJsonAuth<Cart>("/cart", token),
  store: (token: string, store_id: string) =>
    sendJson<Cart>("/cart", { store_id }, { method: "PUT", token }),
  add: (token: string, product_id: string) =>
    sendJson<Cart>("/cart/items", { product_id, quantity: 1 }, { token }),
  quantity: (token: string, id: string, quantity: number) =>
    sendJson<Cart>(
      `/cart/items/${encodeURIComponent(id)}`,
      { quantity },
      { method: "PATCH", token },
    ),
  remove: (token: string, id: string) =>
    sendJson<Cart>(`/cart/items/${encodeURIComponent(id)}`, undefined, {
      method: "DELETE",
      token,
    }),
  checkout: (token: string, idempotencyKey: string) =>
    sendJson<Checkout>("/checkout", undefined, { token, idempotencyKey }),
};
