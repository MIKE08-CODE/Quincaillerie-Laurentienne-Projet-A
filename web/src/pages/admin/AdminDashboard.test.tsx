import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { renderAt } from "../../test/utils";

type Reply = { status?: number; body?: unknown };
type Call = { path: string; params: URLSearchParams };

function mockApi(routes: Record<string, (call: Call) => Reply | undefined>) {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), "http://localhost");
      const call = { path: url.pathname, params: url.searchParams };
      calls.push(call);
      const reply = routes[`${init?.method ?? "GET"} ${url.pathname}`]?.(call);
      if (!reply)
        return new Response(
          JSON.stringify({ detail: { code: "not_found", message: "x" } }),
          { status: 404 },
        );
      return new Response(JSON.stringify(reply.body ?? {}), {
        status: reply.status ?? 200,
        headers: { "Content-Type": "application/json" },
      });
    }),
  );
  return calls;
}

const STJ = "11c69797-0aaa-5225-a694-4a1f20acbc63";
const MTB = "4058154c-d42b-5780-a585-6902ffcb0bfb";
const stores = [
  { id: MTB, name: "Quincaillerie Laurentienne — Mont-Tremblant" },
  { id: STJ, name: "Quincaillerie Laurentienne — Saint-Jérôme" },
].map((s) => ({ ...s, address: "", phone: null, opening_hours: {} }));

const admin = {
  id: "a1",
  email: "admin@example.com",
  first_name: "Alex",
  last_name: "Admin",
  language: "fr",
  role: "admin",
  is_email_verified: true,
  mfa_enabled: true,
  store_ids: [],
};

const item = (overrides: Record<string, unknown>) => ({
  product_id: "p1",
  store_id: MTB,
  sku: "SEL-20",
  name_fr: "Sel de déglaçage 20 kg",
  name_en: "De-icing salt 20 kg",
  on_hand: 4,
  reserved: 0,
  available: 4,
  reorder_threshold: 25,
  status: "low_stock",
  updated_at: "2026-12-08T10:00:00Z",
  ...overrides,
});

const page = (items: unknown[], total = items.length) => ({
  body: { items, total, page: 1, size: 50 },
});

const ORDER_TOTALS: Record<string, number> = {
  paid: 3,
  preparing: 2,
  ready_for_pickup: 1,
};

/** Rapport de ventes comme l'API : une ligne par jour et par magasin demandé. */
function report(params: URLSearchParams): Reply {
  const days = Number(params.get("days") ?? 7);
  const ids = params.getAll("store_id");
  const end = new Date(2026, 11, 8);
  const iso = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const sales = Array.from({ length: days }, (_, i) => {
    const day = new Date(end);
    day.setDate(end.getDate() - (days - 1 - i));
    return ids.map((store_id) => ({
      date: iso(day),
      store_id,
      sales_cents: store_id === STJ ? 20000 : 10000,
      orders: 1,
    }));
  }).flat();
  const total = sales.reduce((sum, s) => sum + s.sales_cents, 0);
  return {
    body: {
      days,
      start: sales[0]?.date,
      end: "2026-12-08",
      timezone: "America/Toronto",
      store_ids: ids,
      sales,
      totals: {
        sales_cents: total,
        orders: sales.length,
        average_basket_cents: Math.round(total / sales.length),
        previous_sales_cents: total / 2,
        previous_orders: sales.length,
        previous_average_basket_cents: Math.round(total / 2 / sales.length),
      },
      status_counts: { picked_up: 12, cancelled: 2, refunded: 1, expired: 4 },
      top_products: [
        {
          product_id: "p9",
          sku: "DCD791D2",
          name_fr: "Perceuse-visseuse 20 V",
          name_en: "20 V drill",
          units: 42,
          sales_cents: 1049958,
        },
      ],
    },
  };
}

function dashboardApi(
  overrides: Record<string, (call: Call) => Reply | undefined> = {},
) {
  return mockApi({
    "POST /api/v1/auth/refresh": () => ({
      body: { access_token: "jeton-admin", expires_in: 900 },
    }),
    "GET /api/v1/auth/me": () => ({ body: admin }),
    "GET /api/v1/stores": () => ({ body: stores }),
    "GET /api/v1/staff/inventory": ({ params }) => {
      const store = params.get("store_id");
      if (params.get("status") === "out_of_stock")
        return store === STJ
          ? page([
              item({
                product_id: "p2",
                store_id: STJ,
                sku: "PERC-996",
                name_fr: "Perceuse à percussion",
                available: 0,
                reorder_threshold: 5,
                status: "out_of_stock",
              }),
            ])
          : page([]);
      return store === MTB ? page([item({})]) : page([]);
    },
    "GET /api/v1/staff/orders": ({ params }) =>
      page([], ORDER_TOTALS[params.get("status") ?? ""] ?? 0),
    "GET /api/v1/admin/dashboard": ({ params }) => report(params),
    ...overrides,
  });
}

describe("Tableau de bord administrateur", () => {
  it("affiche les vraies ventes, le stock sous le seuil et les commandes à traiter", async () => {
    const calls = dashboardApi();
    renderAt("/admin");

    expect(
      await screen.findByRole("heading", { level: 1, name: "Tableau de bord" }),
    ).toBeInTheDocument();
    const risk = screen.getByRole("region", { name: "Rupture imminente" });
    // La rupture (0 disponible) passe avant l'article encore au-dessus de zéro.
    await within(risk).findByText("Perceuse à percussion");
    const rows = within(risk).getAllByRole("listitem");
    expect(rows[0]).toHaveTextContent("Perceuse à percussion");
    expect(rows[0]).toHaveTextContent("Rupture");
    expect(rows[1]).toHaveTextContent("Sel de déglaçage 20 kg");
    expect(rows[1]).toHaveTextContent("4 / seuil 25");
    expect(rows[1]).toHaveTextContent("Mont-Tremblant");

    // 2 articles sous le seuil, dont 1 en rupture.
    expect(
      screen.getByText("Articles sous le seuil").closest(".dash-kpi"),
    ).toHaveTextContent(/2\s*dont 1 en rupture/);
    // Commandes à traiter : somme des magasins (3 payées par magasin × 2 magasins).
    const status = screen.getByRole("region", { name: "Commandes par statut" });
    await waitFor(() =>
      expect(
        within(status).getByText("Payées, à préparer").parentElement,
      ).toHaveTextContent("6"),
    );
    // Ventes réelles : 7 jours × (100 $ + 200 $) = 2 100 $, soit +100 % vs la période précédente.
    const sales = screen
      .getByText("Ventes", { selector: "dt" })
      .closest(".dash-kpi");
    expect(sales).toHaveTextContent(/2\s100\s\$/);
    expect(sales).toHaveTextContent("+100,0 % vs période précédente");
    expect(
      within(status).getByText("Récupérées").parentElement,
    ).toHaveTextContent("12");
    expect(
      within(status).getByText("Annulées ou remboursées").parentElement,
    ).toHaveTextContent("3");
    const top = screen.getByRole("region", { name: "Meilleurs produits" });
    expect(
      within(top).getByRole("row", { name: /Perceuse-visseuse 20 V/ }),
    ).toHaveTextContent(/42\s*10\s500\s\$/);
    const call = calls.find((c) => c.path === "/api/v1/admin/dashboard");
    expect(call?.params.get("days")).toBe("7");
    expect(new Set(call?.params.getAll("store_id"))).toEqual(
      new Set([MTB, STJ]),
    );
  });

  it("filtre par magasin : seules les données de ce magasin sont demandées", async () => {
    const calls = dashboardApi();
    renderAt("/admin");
    const filter = await screen.findByRole("group", {
      name: "Magasin affiché",
    });
    await userEvent.click(
      within(filter).getByRole("button", { name: "Saint-Jérôme" }),
    );
    expect(
      within(filter).getByRole("button", { name: "Saint-Jérôme" }),
    ).toHaveAttribute("aria-pressed", "true");
    const risk = screen.getByRole("region", { name: "Rupture imminente" });
    await waitFor(() => {
      const rows = within(risk).getAllByRole("listitem");
      expect(rows).toHaveLength(1);
      expect(rows[0]).toHaveTextContent("Perceuse à percussion");
    });
    const before = calls.length;
    await userEvent.click(within(filter).getByRole("button", { name: "Tous" }));
    await waitFor(() => expect(calls.length).toBeGreaterThan(before));
    const lastInventory = calls
      .filter((c) => c.path.endsWith("/staff/inventory"))
      .slice(-4);
    expect(new Set(lastInventory.map((c) => c.params.get("store_id")))).toEqual(
      new Set([MTB, STJ]),
    );
  });

  it("propose les ventes en tableau, pour une lecture sans graphique", async () => {
    dashboardApi();
    renderAt("/admin");
    const sales = await screen.findByRole("region", {
      name: "Ventes par jour et par magasin",
    });
    expect(within(sales).getByRole("img")).toBeInTheDocument();
    await userEvent.click(
      within(sales).getByRole("button", { name: "Tableau" }),
    );
    const table = within(sales).getByRole("table", {
      name: "Ventes par période et par magasin",
    });
    expect(within(table).getAllByRole("row")).toHaveLength(8); // en-tête + 7 jours
    expect(
      within(table).getByRole("columnheader", { name: "Mont-Tremblant" }),
    ).toBeInTheDocument();

    await userEvent.selectOptions(screen.getByLabelText("Période"), "28");
    expect(
      screen.getByRole("heading", {
        name: "Ventes par semaine et par magasin",
      }),
    ).toBeInTheDocument();
    expect(
      within(
        screen.getByRole("table", {
          name: "Ventes par période et par magasin",
        }),
      ).getAllByRole("row"),
    ).toHaveLength(5);
  });

  it("garde le tableau de bord utilisable si le stock échoue, puis réessaie", async () => {
    let fail = true;
    dashboardApi({
      "GET /api/v1/staff/inventory": () =>
        fail
          ? {
              status: 500,
              body: { detail: { code: "server_error", message: "x" } },
            }
          : page([]),
    });
    renderAt("/admin");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Les données n'ont pas pu être chargées.",
    );
    expect(
      screen.getByText("Ventes", { selector: "dt" }).closest(".dash-kpi"),
    ).toHaveTextContent(/2\s100\s\$/); // les ventes restent affichées
    fail = false;
    await userEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(
      await screen.findByText("Tout le stock est au-dessus des seuils."),
    ).toBeInTheDocument();
  });

  it("montre les sections à venir sans lien et mène aux produits", async () => {
    dashboardApi();
    renderAt("/admin");
    const nav = await screen.findByRole("navigation", {
      name: "Administration",
    });
    expect(within(nav).getByRole("link", { name: "Produits" })).toHaveAttribute(
      "href",
      "/admin/produits",
    );
    // Promotions, codes et documents sont livrés (outils L3) ; seule la gestion des catégories reste à venir.
    expect(
      within(nav).getByRole("link", {
        name: "Import, promotions et documents",
      }),
    ).toHaveAttribute("href", "/admin/outils");
    const upcoming = within(nav)
      .getByText("Catégories et marques")
      .closest("[aria-disabled]");
    expect(upcoming).toHaveAttribute("aria-disabled", "true");
    expect(upcoming).toHaveTextContent("Bientôt");
    expect(
      within(nav).queryByRole("link", { name: /Catégories et marques/ }),
    ).toBeNull();
  });

  it("signale une période sans ventes", async () => {
    dashboardApi({
      "GET /api/v1/admin/dashboard": ({ params }) => {
        const reply = report(params) as { body: Record<string, unknown> };
        const body = reply.body as {
          sales: { sales_cents: number }[];
          totals: Record<string, number>;
          top_products: unknown[];
        };
        body.sales.forEach((row) => (row.sales_cents = 0));
        body.totals = {
          sales_cents: 0,
          orders: 0,
          average_basket_cents: 0,
          previous_sales_cents: 0,
          previous_orders: 0,
          previous_average_basket_cents: 0,
        };
        body.top_products = [];
        return reply;
      },
    });
    renderAt("/admin");
    expect(
      await screen.findAllByText("Aucune vente sur cette période."),
    ).toHaveLength(2);
    expect(
      screen.getByText("Ventes", { selector: "dt" }).closest(".dash-kpi"),
    ).toHaveTextContent("Aucune vente sur la période précédente");
  });

  it("refuse le tableau de bord à un compte qui n'est pas administrateur", async () => {
    dashboardApi({
      "GET /api/v1/auth/me": () => ({ body: { ...admin, role: "manager" } }),
    });
    renderAt("/admin");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "réservée aux administrateurs",
    );
  });
});
