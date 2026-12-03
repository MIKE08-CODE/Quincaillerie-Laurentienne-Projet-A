import { screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { renderAt } from "../../test/utils";

type Reply = { status?: number; body?: unknown };

/** Faux serveur : session restaurée par cookie, puis routes des commandes. Enregistre les en-têtes. */
function mockServer(routes: Record<string, Reply>) {
  const seen: { path: string; auth?: string }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), "http://localhost");
      const method = init?.method ?? "GET";
      seen.push({
        path: url.pathname,
        auth: (init?.headers as Record<string, string> | undefined)
          ?.Authorization,
      });
      const reply = routes[`${method} ${url.pathname}`];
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
  return seen;
}

const session = {
  "POST /api/v1/auth/refresh": {
    body: {
      access_token: "jeton-acces",
      token_type: "bearer",
      expires_in: 900,
    },
  },
  "GET /api/v1/auth/me": {
    body: {
      id: "u1",
      email: "marie@example.com",
      first_name: "Marie",
      last_name: "Gagnon",
      language: "fr",
      role: "client",
      is_email_verified: true,
      mfa_enabled: false,
      store_ids: [],
    },
  },
};

const order = (status: string) => ({
  id: "o1",
  number: "QL-ABCD1234",
  status,
  store_id: "s1",
  store_name: "Quincaillerie Laurentienne — Saint-Jérôme",
  total_cents: 29895,
  created_at: "2026-12-02T15:00:00Z",
  subtotal_cents: 25998,
  discount_cents: 0,
  gst_cents: 1300,
  qst_cents: 2597,
  items: [
    {
      product_id: "p1",
      name: "Perceuse-visseuse sans fil 18 V",
      quantity: 2,
      unit_price_cents: 12999,
      line_total_cents: 25998,
    },
  ],
  history: [
    { status: "paid", at: "2026-12-02T15:01:00Z" },
    { status: "preparing", at: "2026-12-02T15:30:00Z" },
    ...(status === "ready_for_pickup"
      ? [{ status: "ready_for_pickup", at: "2026-12-02T16:00:00Z" }]
      : []),
  ],
});

describe("Mes commandes", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("liste les commandes du client connecté avec le jeton d'accès", async () => {
    const seen = mockServer({
      ...session,
      "GET /api/v1/orders": {
        body: { items: [order("paid")], page: 1, size: 20, total: 1 },
      },
    });
    renderAt("/commandes");
    expect(
      await screen.findByRole("link", { name: "QL-ABCD1234" }),
    ).toHaveAttribute("href", "/commandes/o1");
    expect(screen.getByText("Payée")).toBeInTheDocument();
    expect(seen.find((c) => c.path === "/api/v1/orders")?.auth).toBe(
      "Bearer jeton-acces",
    );
  });

  it("affiche le détail : articles, taxes et chronologie", async () => {
    mockServer({
      ...session,
      "GET /api/v1/orders/o1": { body: order("preparing") },
    });
    renderAt("/commandes/o1");
    expect(
      await screen.findByRole("heading", { name: "Commande QL-ABCD1234" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/2 × Perceuse-visseuse sans fil 18 V/),
    ).toBeInTheDocument();
    expect(screen.getByText("TPS (5 %)")).toBeInTheDocument();
    expect(screen.getByText("TVQ (9,975 %)")).toBeInTheDocument();
    expect(screen.getAllByText("En préparation").length).toBeGreaterThan(0);
    expect(
      screen.queryByRole("img", { name: /Code QR/ }),
    ).not.toBeInTheDocument(); // pas encore prête
  });

  it("affiche le code QR quand la commande est prête, sans appel à un service tiers", async () => {
    const fixtureQr = [
      btoa(JSON.stringify({ o: "o1" })),
      btoa("signature"),
    ].join(".");
    const seen = mockServer({
      ...session,
      "GET /api/v1/orders/o1": { body: order("ready_for_pickup") },
      "GET /api/v1/orders/o1/pickup-qr": {
        body: {
          order_id: "o1",
          token: fixtureQr,
          qr_payload: fixtureQr,
          expires_at: "2026-12-09T16:00:00Z",
        },
      },
    });
    renderAt("/commandes/o1");
    const image = await screen.findByRole("img", {
      name: "Code QR de cueillette de la commande QL-ABCD1234",
    });
    expect(image.getAttribute("src")).toMatch(/^data:image\/png;base64,/); // produit localement
    expect(
      screen.getByText(/comptoir de cueillette du magasin/),
    ).toBeInTheDocument();
    expect(seen.every((c) => c.path.startsWith("/api/v1/"))).toBe(true);
  });

  it("commande d'un autre client : message « introuvable »", async () => {
    mockServer({
      ...session,
      "GET /api/v1/orders/o1": {
        status: 404,
        body: { detail: { code: "order_not_found", message: "x" } },
      },
    });
    renderAt("/commandes/o1");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Commande introuvable.",
    );
  });

  it("sans session : invite à se connecter", async () => {
    mockServer({
      "POST /api/v1/auth/refresh": {
        status: 401,
        body: { detail: { code: "invalid_refresh_token", message: "x" } },
      },
    });
    renderAt("/commandes");
    expect(
      await screen.findByText("Connectez-vous pour voir vos commandes."),
    ).toBeInTheDocument();
  });

  it("aucune commande", async () => {
    mockServer({
      ...session,
      "GET /api/v1/orders": {
        body: { items: [], page: 1, size: 20, total: 0 },
      },
    });
    renderAt("/commandes");
    expect(
      await screen.findByText("Vous n'avez encore passé aucune commande."),
    ).toBeInTheDocument();
  });
});
