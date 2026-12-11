import { postJson } from "./client";
import { signedRequest } from "./session";

/** Limites du panier, identiques à l'API (RA-A-07). */
export const MAX_ITEM_QUANTITY = 20;
export const MAX_CART_LINES = 50;

export type OrderStatus =
  | "pending_payment"
  | "paid"
  | "preparing"
  | "ready_for_pickup"
  | "picked_up"
  | "cancelled"
  | "refunded"
  | "expired";

export type OrderSummary = {
  id: string;
  number: string;
  status: OrderStatus;
  store_id: string;
  store_name: string;
  total_cents: number;
  created_at: string;
};

export type OrderItem = {
  product_id: string;
  name: string;
  quantity: number;
  unit_price_cents: number;
  line_total_cents: number;
};

export type Order = OrderSummary & {
  subtotal_cents: number;
  discount_cents: number;
  gst_cents: number;
  qst_cents: number;
  items: OrderItem[];
  history: { status: OrderStatus; at: string }[];
};

export type Pickup = {
  order_id: string;
  qr_payload: string;
  expires_at: string;
};

export type CartItem = {
  id: string;
  product_id: string;
  sku: string;
  name_fr: string;
  name_en: string;
  main_image_url: string | null;
  unit_price_cents: number;
  quantity: number;
  line_total_cents: number;
  is_available: boolean;
};

export type Cart = {
  store_id: string | null;
  store_name: string | null;
  items: CartItem[];
  item_count: number;
  subtotal_cents: number;
  has_unavailable_items: boolean;
};

export type Checkout = {
  order_id: string;
  publishable_key: string;
  client_secret: string;
  subtotal_cents: number;
  discount_cents: number;
  gst_cents: number;
  qst_cents: number;
  total_cents: number;
};

export const commerce = {
  cart: () => signedRequest<Cart>("/cart"),
  merge: (
    store_id: string | null,
    items: { product_id: string; quantity: number }[],
  ) =>
    signedRequest<Cart & { ignored_items: { product_id: string }[] }>(
      "/cart/merge",
      "POST",
      {
        store_id,
        items,
      },
    ),
  store: (store_id: string) =>
    signedRequest<Cart>("/cart", "PUT", { store_id }),
  add: (product_id: string, quantity = 1) =>
    signedRequest<Cart>("/cart/items", "POST", { product_id, quantity }),
  quantity: (id: string, quantity: number) =>
    signedRequest<Cart>(`/cart/items/${id}`, "PATCH", { quantity }),
  remove: (id: string) => signedRequest<Cart>(`/cart/items/${id}`, "DELETE"),
  checkout: (idempotencyKey: string) =>
    signedRequest<Checkout>("/checkout", "POST", undefined, idempotencyKey),
  orders: (page: number) =>
    signedRequest<{
      items: OrderSummary[];
      total: number;
      page: number;
      size: number;
    }>(`/orders?page=${page}&size=20`),
  order: (id: string) => signedRequest<Order>(`/orders/${id}`),
  pickup: (id: string) => signedRequest<Pickup>(`/orders/${id}/pickup-qr`),
  /** Annulation avant la préparation (A-ORD-09) : remboursement et stock libéré par l'API. */
  cancel: (id: string) => signedRequest<Order>(`/orders/${id}/cancel`, "POST"),
};

export type ChatStatus =
  | "answered"
  | "insufficient"
  | "refused"
  | "safety"
  | "redirect"
  /** Quota ou panne du fournisseur d'IA (ADR-015) : le texte de l'API l'explique, rien n'est inventé. */
  | "unavailable";

export type ChatReply = {
  session_id: string;
  message_id: string;
  answer: string;
  status: ChatStatus;
  sources: { title: string; source_path: string; category: string }[];
  grounded: boolean;
};

/** Conseiller Laurentien (agent RAG) : public, sans connexion. */
export const chatApi = {
  send: (message: string, language: "fr" | "en", sessionId: string | null) =>
    postJson<ChatReply>("/chat/messages", {
      message: message.trim(),
      language,
      session_id: sessionId ?? undefined,
    }),
  feedback: (messageId: string, helpful: boolean) =>
    postJson<void>("/chat/feedback", { message_id: messageId, helpful }),
};

/** « Quincaillerie Laurentienne — Saint-Jérôme » → « Saint-Jérôme ». */
export function shortStoreName(name: string | null | undefined): string {
  if (!name) return "";
  const parts = name.split(/\s+[—–-]\s+/);
  return parts[parts.length - 1] ?? name;
}
