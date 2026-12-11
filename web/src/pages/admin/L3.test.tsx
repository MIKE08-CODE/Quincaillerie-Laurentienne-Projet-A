import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { renderAt } from "../../test/utils";

type Reply = { status?: number; body?: unknown };
type Call = {
  path: string;
  method: string;
  body: unknown;
  headers: Record<string, string>;
  search: string;
};

function mockApi(routes: Record<string, Reply | ((call: Call) => Reply)>) {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), "http://localhost");
      const raw = init?.body;
      const call: Call = {
        path: url.pathname,
        search: url.search,
        method: init?.method ?? "GET",
        body: typeof raw === "string" ? JSON.parse(raw) : raw,
        headers: (init?.headers as Record<string, string>) ?? {},
      };
      calls.push(call);
      const route = routes[`${call.method} ${call.path}`];
      const reply = typeof route === "function" ? route(call) : route;
      if (!reply)
        return new Response(
          JSON.stringify({ detail: { code: "not_found", message: "x" } }),
          { status: 404 },
        );
      if (reply.status === 204) return new Response(null, { status: 204 });
      return new Response(JSON.stringify(reply.body ?? {}), {
        status: reply.status ?? 200,
        headers: { "Content-Type": "application/json" },
      });
    }),
  );
  return calls;
}

const error = (status: number, code: string) => ({
  status,
  body: { detail: { code, message: code } },
});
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
const client = {
  ...admin,
  id: "c1",
  email: "c@example.com",
  first_name: "Chloé",
  last_name: "Client",
  role: "client",
};
const session = (user: typeof admin) => ({
  "POST /api/v1/auth/refresh": {
    body: { access_token: "jeton", expires_in: 900 },
  },
  "GET /api/v1/auth/me": { body: user },
  "GET /api/v1/stores": {
    body: [
      {
        id: "s1",
        name: "Quincaillerie Laurentienne — Saint-Jérôme",
        address: "",
        phone: "",
        opening_hours: {},
      },
    ],
  },
});
const member = {
  id: "u1",
  email: "julie@example.com",
  first_name: "Julie",
  last_name: "Roy",
  language: "fr",
  role: "clerk",
  store_ids: ["s1"],
  is_active: true,
  mfa_enabled: false,
  last_login_at: null,
  created_at: "2026-12-01T10:00:00Z",
};

describe("Personnel (A-ADM-02)", () => {
  it("liste le personnel, désactive un compte et crée une invitation", async () => {
    const calls = mockApi({
      ...session(admin),
      "GET /api/v1/admin/staff": {
        body: { items: [member], page: 1, size: 20, total: 1 },
      },
      "POST /api/v1/admin/staff/u1/deactivate": {
        body: { ...member, is_active: false },
      },
      "POST /api/v1/admin/staff": {
        status: 201,
        body: { ...member, id: "u2" },
      },
    });
    renderAt("/admin/personnel");
    expect(await screen.findByText("julie@example.com")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Désactiver" }));
    await waitFor(() =>
      expect(
        calls.some((c) => c.path === "/api/v1/admin/staff/u1/deactivate"),
      ).toBe(true),
    );
    await userEvent.type(screen.getByLabelText("Courriel"), "marc@example.com");
    await userEvent.type(screen.getByLabelText("Prénom"), "Marc");
    await userEvent.type(screen.getByLabelText("Nom"), "Tremblay");
    await userEvent.click(screen.getByLabelText("Saint-Jérôme"));
    await userEvent.click(
      screen.getByRole("button", { name: "Créer et envoyer l'invitation" }),
    );
    expect(
      await screen.findByText(/un lien pour définir le mot de passe/),
    ).toBeInTheDocument();
    const created = calls.find(
      (c) => c.method === "POST" && c.path === "/api/v1/admin/staff",
    );
    expect(created?.body).toMatchObject({
      email: "marc@example.com",
      role: "clerk",
      store_ids: ["s1"],
    });
  });

  it("affiche le journal d'audit avec l'auteur et le changement de prix", async () => {
    mockApi({
      ...session(admin),
      "GET /api/v1/admin/audit": {
        body: {
          items: [
            {
              id: "e1",
              action: "price_changed",
              actor_id: "a1",
              actor_name: "Alex Admin",
              target_type: "product",
              target_id: "p1",
              details: { sku: "PERC-18V", before: 12999, after: 11999 },
              created_at: "2026-12-10T15:00:00Z",
            },
          ],
          page: 1,
          size: 25,
          total: 1,
        },
      },
    });
    renderAt("/admin/audit");
    expect(await screen.findByText("Alex Admin")).toBeInTheDocument();
    expect(screen.getByText("12999 → 11999")).toBeInTheDocument();
    expect(screen.getByText("Produit PERC-18V")).toBeInTheDocument();
  });
});

describe("Droits Loi 25 (A-PRV-03)", () => {
  it("exige le mot de passe et la confirmation avant de supprimer le compte", async () => {
    const calls = mockApi({
      ...session(client),
      "GET /api/v1/auth/me/export": { body: { profile: {} } },
      "POST /api/v1/auth/me/delete-request": error(409, "open_orders"),
    });
    renderAt("/compte");
    const submit = await screen.findByRole("button", {
      name: "Supprimer définitivement",
    });
    expect(submit).toBeDisabled();
    await userEvent.type(
      screen.getByLabelText("Mot de passe actuel"),
      "Rivière-Pelle-42",
    );
    await userEvent.click(
      screen.getByLabelText(/la suppression est définitive/),
    );
    await userEvent.click(submit);
    expect(
      await screen.findByText(/Une commande payée est en cours/),
    ).toBeInTheDocument();
    const sent = calls.find((c) => c.path === "/api/v1/auth/me/delete-request");
    expect(sent?.body).toEqual({ password: "Rivière-Pelle-42", confirm: true });
  });
});

describe("Outils d'administration (A-ADM-06, A-ORD-10, A-ADM-05)", () => {
  it("vérifie le CSV avant d'autoriser l'importation", async () => {
    const calls = mockApi({
      ...session(admin),
      "GET /api/v1/admin/promo-codes": { body: [] },
      "GET /api/v1/admin/rag/documents": { body: [] },
      "POST /api/v1/admin/products/import": (c) =>
        c.search.includes("dry_run=true")
          ? {
              body: {
                dry_run: true,
                valid: true,
                rows: 1,
                created: 1,
                updated: 0,
                errors: [],
              },
            }
          : {
              body: {
                dry_run: false,
                valid: true,
                rows: 1,
                created: 1,
                updated: 0,
                errors: [],
              },
            },
    });
    renderAt("/admin/outils");
    const importer = await screen.findByRole("button", { name: "Importer" });
    expect(importer).toBeDisabled();
    const file = new File(["sku;name_fr;name_en;price\nA-1;A;A;1\n"], "p.csv", {
      type: "text/csv",
    });
    await userEvent.upload(screen.getByLabelText("Fichier CSV"), file);
    await userEvent.click(
      screen.getByRole("button", { name: "Vérifier le fichier" }),
    );
    expect(await screen.findByText(/1 création\(s\)/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Importer" }));
    expect(await screen.findByText(/Importation terminée/)).toBeInTheDocument();
    expect(
      calls.filter((c) => c.path === "/api/v1/admin/products/import"),
    ).toHaveLength(2);
  });
});

describe("Connexion avec Google (A-AUTH-08)", () => {
  it("propose Google avec le consentement et affiche l'erreur de retour", async () => {
    mockApi({ "POST /api/v1/auth/refresh": error(401, "invalid_token") });
    renderAt("/connexion?google=staff_password_required");
    const link = await screen.findByRole("link", {
      name: "Continuer avec Google",
    });
    expect(link.getAttribute("href")).toContain("/auth/google/start");
    expect(link.getAttribute("href")).toContain("accept_privacy_policy=false");
    await userEvent.click(
      screen.getByLabelText(/politique de confidentialité/),
    );
    expect(link.getAttribute("href")).toContain("accept_privacy_policy=true");
    expect(screen.getByText(/mot de passe et la MFA/)).toBeInTheDocument();
  });
});
