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

export const PAGE_SIZE = 20;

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
  availability: {
    store_id: string;
    store_name: string;
    status: "in_stock" | "low_stock" | "out_of_stock";
  }[];
}

export const catalogApi = {
  product: (id: string) =>
    getJson<ProductDetail>(`/products/${encodeURIComponent(id)}`),
  categories: () => getJson<CategoryNode[]>("/categories"),
  products: (page: number, categoryId?: string | null) =>
    getJson<Page<ProductSummary>>("/products", {
      page,
      size: PAGE_SIZE,
      sort: "name_asc",
      category_id: categoryId ?? undefined,
    }),
};
