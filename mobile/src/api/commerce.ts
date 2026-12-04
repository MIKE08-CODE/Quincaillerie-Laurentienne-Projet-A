import { signedRequest } from "./session";

export type OrderSummary = {
  id: string;
  number: string;
  status: string;
  store_name: string;
  total_cents: number;
};
export type Order = OrderSummary & {
  history: { status: string; at: string }[];
  items: {
    product_id: string;
    name: string;
    quantity: number;
    line_total_cents: number;
  }[];
};
export type Pickup = {
  order_id: string;
  qr_payload: string;
  expires_at: string;
};
export type Cart = {
  store_id: string | null;
  subtotal_cents: number;
  has_unavailable_items: boolean;
  items: {
    id: string;
    name_fr: string;
    name_en: string;
    quantity: number;
    line_total_cents: number;
    is_available: boolean;
  }[];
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
      { store_id, items },
    ),
  store: (store_id: string) =>
    signedRequest<Cart>("/cart", "PUT", { store_id }),
  add: (product_id: string) =>
    signedRequest<Cart>("/cart/items", "POST", { product_id, quantity: 1 }),
  quantity: (id: string, quantity: number) =>
    signedRequest<Cart>(`/cart/items/${id}`, "PATCH", { quantity }),
  remove: (id: string) => signedRequest<Cart>(`/cart/items/${id}`, "DELETE"),
  checkout: (key: string) =>
    signedRequest<Checkout>("/checkout", "POST", undefined, key),
  orders: (page: number) =>
    signedRequest<{ items: OrderSummary[]; total: number }>(
      `/orders?page=${page}&size=20`,
    ),
  order: (id: string) => signedRequest<Order>(`/orders/${id}`),
  pickup: (id: string) => signedRequest<Pickup>(`/orders/${id}/pickup-qr`),
};
