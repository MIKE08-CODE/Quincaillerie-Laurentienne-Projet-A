/** Outils de test : API simulée et données d'exemple. */
import type { CategoryNode, Page, ProductSummary } from "../api/catalog";

type Reply = { status?: number; body?: unknown } | undefined;
export type Handler = (url: URL, init: RequestInit) => Reply;

export function mockApi(handler: Handler) {
  const fetchMock = jest.fn(async (input: string, init: RequestInit = {}) => {
    const url = new URL(input);
    const reply = handler(url, init) ?? {
      status: 404,
      body: { detail: { code: "not_found" } },
    };
    const status = reply.status ?? 200;
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => reply.body,
    } as Response;
  });
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock;
}

export function bodyOf(init: RequestInit | undefined): Record<string, unknown> {
  return JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
}

export const categories: CategoryNode[] = [
  {
    id: "c-outils",
    slug: "outils",
    name_fr: "Outils",
    name_en: "Tools",
    children: [
      {
        id: "c-perceuses",
        slug: "perceuses",
        name_fr: "Perceuses",
        name_en: "Drills",
        children: [],
      },
    ],
  },
  {
    id: "c-saison",
    slug: "saisonnier",
    name_fr: "Saisonnier",
    name_en: "Seasonal",
    children: [],
  },
];

export function product(
  overrides: Partial<ProductSummary> = {},
): ProductSummary {
  return {
    id: "p1",
    sku: "PERC-18V",
    name_fr: "Perceuse-visseuse 18 V",
    name_en: "18 V drill driver",
    brand: "Laurentide Pro",
    price_cents: 12999,
    main_image_url: null,
    category_id: "c-perceuses",
    ...overrides,
  };
}

export function page<T>(items: T[], total = items.length): Page<T> {
  return { items, page: 1, size: 20, total };
}
