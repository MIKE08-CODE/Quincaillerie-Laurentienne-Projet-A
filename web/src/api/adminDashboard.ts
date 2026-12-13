/**
 * Données RÉELLES du tableau de bord administrateur, lues dans les routes existantes du personnel
 * (l'administrateur a accès à tous les magasins) :
 * - GET /staff/inventory?status=low_stock|out_of_stock : articles sous le seuil de réapprovisionnement;
 * - GET /staff/orders?status=… : nombre de commandes à traiter (le total de la page suffit).
 * Les ventes, le panier moyen et les meilleurs produits n'ont pas encore de route : voir demoData.ts.
 */
import { getJsonAuth } from "./client";

export interface InventoryItem {
  product_id: string;
  store_id: string;
  sku: string;
  name_fr: string;
  name_en: string;
  on_hand: number;
  reserved: number;
  available: number;
  reorder_threshold: number;
  status: "in_stock" | "low_stock" | "out_of_stock";
  updated_at: string;
}

interface Page<T> {
  items: T[];
  page: number;
  size: number;
  total: number;
}

export const LIVE_ORDER_STATUSES = [
  "paid",
  "preparing",
  "ready_for_pickup",
] as const;
export type LiveOrderStatus = (typeof LIVE_ORDER_STATUSES)[number];

export interface LiveSnapshot {
  /** Articles sous le seuil, tous magasins sélectionnés, du plus urgent au moins urgent. */
  atRisk: InventoryItem[];
  lowStockTotal: number;
  outOfStockTotal: number;
  orders: Record<LiveOrderStatus, number>;
}

const MAX_PAGE = 50; // plafond de l'API

/** Part du seuil encore disponible : 0 = rupture, 1 = pile au seuil. */
export function stockRatio(item: InventoryItem): number {
  return item.reorder_threshold > 0
    ? item.available / item.reorder_threshold
    : item.available;
}

export async function loadLiveSnapshot(
  token: string,
  storeIds: string[],
  signal?: AbortSignal,
): Promise<LiveSnapshot> {
  const inventory = (store_id: string, status: InventoryItem["status"]) =>
    getJsonAuth<Page<InventoryItem>>(
      "/staff/inventory",
      token,
      { store_id, status, size: MAX_PAGE },
      signal,
    );
  const orderCount = (store_id: string, status: LiveOrderStatus) =>
    getJsonAuth<Page<unknown>>(
      "/staff/orders",
      token,
      { store_id, status, size: 1 },
      signal,
    ).then((page) => page.total);

  const [low, out, counts] = await Promise.all([
    Promise.all(storeIds.map((id) => inventory(id, "low_stock"))),
    Promise.all(storeIds.map((id) => inventory(id, "out_of_stock"))),
    Promise.all(
      LIVE_ORDER_STATUSES.map((status) =>
        Promise.all(storeIds.map((id) => orderCount(id, status))).then(
          (totals) => totals.reduce((sum, n) => sum + n, 0),
        ),
      ),
    ),
  ]);

  const atRisk = [...out, ...low]
    .flatMap((page) => page.items)
    .sort((a, b) => stockRatio(a) - stockRatio(b) || a.available - b.available);

  return {
    atRisk,
    lowStockTotal: low.reduce((sum, page) => sum + page.total, 0),
    outOfStockTotal: out.reduce((sum, page) => sum + page.total, 0),
    orders: Object.fromEntries(
      LIVE_ORDER_STATUSES.map((status, i) => [status, counts[i]]),
    ) as Record<LiveOrderStatus, number>,
  };
}

/** Ventes RÉELLES (GET /admin/dashboard) : nettes hors taxes, jours du Québec. */
export interface DashboardReport {
  days: number;
  start: string;
  end: string;
  timezone: string;
  store_ids: string[];
  sales: {
    date: string;
    store_id: string;
    sales_cents: number;
    orders: number;
  }[];
  totals: {
    sales_cents: number;
    orders: number;
    average_basket_cents: number;
    previous_sales_cents: number;
    previous_orders: number;
    previous_average_basket_cents: number;
  };
  status_counts: Record<string, number>;
  top_products: {
    product_id: string;
    sku: string;
    name_fr: string;
    name_en: string;
    units: number;
    sales_cents: number;
  }[];
}

export function loadDashboard(
  token: string,
  days: number,
  storeIds: string[],
  signal?: AbortSignal,
): Promise<DashboardReport> {
  const params = new URLSearchParams({ days: String(days) });
  storeIds.forEach((id) => params.append("store_id", id));
  return getJsonAuth<DashboardReport>(
    `/admin/dashboard?${params.toString()}`,
    token,
    {},
    signal,
  );
}
