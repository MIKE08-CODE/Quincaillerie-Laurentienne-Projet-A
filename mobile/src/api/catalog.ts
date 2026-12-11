import type { Language } from "../i18n";
import { getJson } from "./client";

export interface Page<T> {
  items: T[];
  page: number;
  size: number;
  total: number;
}

export interface CategoryNode {
  id: string;
  slug: string;
  name_fr: string;
  name_en: string;
  children: CategoryNode[];
}

export interface ProductSummary {
  id: string;
  sku: string;
  name_fr: string;
  name_en: string;
  brand: string | null;
  price_cents: number;
  main_image_url: string | null;
  category_id: string | null;
}

export type StockStatus = "in_stock" | "low_stock" | "out_of_stock";

export interface StoreAvailability {
  store_id: string;
  store_name: string;
  status: StockStatus;
}

export interface ProductDetail extends ProductSummary {
  description_fr: string | null;
  description_en: string | null;
  specs: Record<string, unknown>;
  images: {
    id: string;
    url: string;
    alt_fr: string | null;
    alt_en: string | null;
  }[];
  availability: StoreAvailability[];
}

export type DayKey = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";

export interface Store {
  id: string;
  name: string;
  address: string;
  phone: string | null;
  /** Heures par jour, p. ex. `{ mon: ["08:00", "21:00"] }`; jour absent ou vide : fermé. */
  opening_hours: Partial<Record<DayKey, string[] | null>>;
}

export type ProductSort =
  "newest" | "price_asc" | "price_desc" | "name_asc" | "name_desc";
export const SORTS: ProductSort[] = [
  "newest",
  "price_asc",
  "price_desc",
  "name_asc",
  "name_desc",
];

export const PAGE_SIZE = 20;

export const catalogApi = {
  categories: () => getJson<CategoryNode[]>("/categories"),
  stores: () => getJson<Store[]>("/stores"),
  products: ({
    page = 1,
    categoryId,
    sort = "newest",
    lang = "fr",
    size = PAGE_SIZE,
  }: {
    page?: number;
    categoryId?: string | null;
    sort?: ProductSort;
    lang?: Language;
    size?: number;
  } = {}) =>
    getJson<Page<ProductSummary>>("/products", {
      page,
      size,
      sort,
      lang,
      category_id: categoryId ?? undefined,
    }),
  search: (q: string, page = 1) =>
    getJson<Page<ProductSummary>>("/search", {
      q: q.trim(),
      page,
      size: PAGE_SIZE,
    }),
  product: (id: string) =>
    getJson<ProductDetail>(`/products/${encodeURIComponent(id)}`),
  availability: (id: string) =>
    getJson<StoreAvailability[]>(
      `/products/${encodeURIComponent(id)}/availability`,
    ),
};

const DAYS: DayKey[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

/** Heures d'ouverture du jour, ou `null` si le magasin est fermé. */
export function hoursToday(
  store: Store,
  now = new Date(),
): [string, string] | null {
  const hours = store.opening_hours[DAYS[now.getDay()] as DayKey];
  return hours && hours.length >= 2
    ? [hours[0] as string, hours[1] as string]
    : null;
}

/** Avis publiés (A-CAT-05) : seulement après modération. */
export type Review = {
  id: string;
  rating: number;
  title: string;
  body: string;
  author: string;
  created_at: string;
};

export type ReviewPage = {
  items: Review[];
  total: number;
  average_rating: number | null;
  review_count: number;
};

export const reviewsApi = {
  forProduct: (id: string) =>
    getJson<ReviewPage>(`/products/${encodeURIComponent(id)}/reviews`, {
      page: 1,
      size: 5,
    }),
  /** « Souvent achetés ensemble » (A-CAT-06) : vide sans données suffisantes. */
  related: (id: string) =>
    getJson<ProductSummary[]>(`/products/${encodeURIComponent(id)}/related`),
};
