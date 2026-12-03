/**
 * Commandes du client et code QR de cueillette (contrat d'API §15.3; API #74 / PR #107).
 */
import { getJsonAuth } from "./client";

export type OrderStatus =
  | "pending_payment"
  | "paid"
  | "preparing"
  | "ready_for_pickup"
  | "picked_up"
  | "cancelled"
  | "refunded"
  | "expired";

export interface OrderSummary {
  id: string;
  number: string;
  status: OrderStatus;
  store_id: string;
  store_name: string;
  total_cents: number;
  created_at: string;
}

export interface OrderItem {
  product_id: string;
  name: string;
  quantity: number;
  unit_price_cents: number;
  line_total_cents: number;
}

export interface OrderDetail extends OrderSummary {
  subtotal_cents: number;
  discount_cents: number;
  gst_cents: number;
  qst_cents: number;
  items: OrderItem[];
  history: { status: OrderStatus; at: string }[];
}

export interface PickupQr {
  order_id: string;
  token: string;
  qr_payload: string;
  expires_at: string;
}

export interface Page<T> {
  items: T[];
  page: number;
  size: number;
  total: number;
}

export const listOrders = (token: string, page = 1) =>
  getJsonAuth<Page<OrderSummary>>("/orders", token, { page, size: 20 });

export const getOrder = (token: string, id: string, signal?: AbortSignal) =>
  getJsonAuth<OrderDetail>(
    `/orders/${encodeURIComponent(id)}`,
    token,
    {},
    signal,
  );

export const getPickupQr = (token: string, id: string) =>
  getJsonAuth<PickupQr>(`/orders/${encodeURIComponent(id)}/pickup-qr`, token);
