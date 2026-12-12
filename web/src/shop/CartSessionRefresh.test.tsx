import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AuthProvider, useAuth } from "../auth/AuthContext";
import { CartProvider, useCart } from "./CartContext";

vi.mock("./StoresContext", () => ({
  useStores: () => ({
    preferredId: "store-1",
    setPreferred: vi.fn(),
  }),
}));

vi.mock("../pages/cart/guestCart", () => {
  const guest = { store_id: null, items: [] };
  return {
    guestCartSnapshot: () => guest,
    useGuestCart: () => guest,
    saveGuestCart: vi.fn(),
  };
});

const me = {
  id: "u1",
  email: "recette@example.com",
  first_name: "Recette",
  last_name: "Client",
  language: "fr",
  role: "client",
  is_email_verified: true,
  mfa_enabled: false,
  store_ids: [],
};

const product = {
  id: "product-1",
  name_fr: "Colle a bois",
  name_en: "Wood glue",
  price_cents: 999,
};

function cart(quantity: number) {
  return {
    store_id: "store-1",
    items: quantity
      ? [
          {
            id: "line-1",
            product_id: product.id,
            name_fr: product.name_fr,
            name_en: product.name_en,
            quantity,
            line_total_cents: 999 * quantity,
            unavailable_reason: null,
          },
        ]
      : [],
    subtotal_cents: 999 * quantity,
    has_unavailable_items: false,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("panier et renouvellement de session", () => {
  it("affiche exactement un article apres renouvellement", async () => {
    let refreshes = 0;
    let rejected = 0;
    let additions = 0;
    let freshReads = 0;
    let quantity = 0;

    let release!: () => void;

    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input), "http://localhost");
        const route = `${init?.method ?? "GET"} ${url.pathname}`;
        const auth = new Headers(init?.headers).get("Authorization");

        if (route === "POST /api/v1/auth/refresh") {
          refreshes += 1;
          return Response.json({
            access_token: `jeton-${refreshes}`,
            expires_in: 900,
            token_type: "bearer",
          });
        }

        if (route === "GET /api/v1/auth/me") {
          return Response.json(me);
        }

        if (route === "GET /api/v1/cart") {
          if (auth === "Bearer jeton-2") freshReads += 1;
          return Response.json(cart(quantity));
        }

        if (route === "POST /api/v1/cart/items") {
          if (auth === "Bearer jeton-1") {
            rejected += 1;
            return Response.json(
              { detail: { code: "invalid_token", message: "Expire" } },
              { status: 401 },
            );
          }

          if (auth === "Bearer jeton-2") {
            await gate;
            additions += 1;
            quantity += 1;
            return Response.json(cart(quantity));
          }
        }

        return Response.json({}, { status: 404 });
      }),
    );

    function Probe() {
      const auth = useAuth();
      const basket = useCart();

      return (
        <>
          <p>Jeton : {auth.token ?? "aucun"}</p>
          <p>Etat : {basket.status}</p>
          <p>Articles : {basket.count}</p>
          <p>Total : {basket.subtotalCents}</p>
          <p>Probleme : {basket.problem ?? "aucun"}</p>
          <button
            type="button"
            disabled={basket.status !== "ready" || basket.busy}
            onClick={() => void basket.add(product)}
          >
            Ajouter
          </button>
        </>
      );
    }

    render(
      <AuthProvider>
        <CartProvider>
          <Probe />
        </CartProvider>
      </AuthProvider>,
    );

    await screen.findByText("Etat : ready");

    try {
      await act(async () => {
        screen.getByRole("button", { name: "Ajouter" }).click();
      });

      await waitFor(() => expect(freshReads).toBeGreaterThan(0));

      expect(screen.getByText("Articles : 0")).toBeInTheDocument();
    } finally {
      await act(async () => {
        release();
      });
    }

    expect(rejected).toBe(1);
    expect(refreshes).toBe(2);
    expect(additions).toBe(1);

    expect(await screen.findByText("Articles : 1")).toBeInTheDocument();
    expect(screen.getByText("Total : 999")).toBeInTheDocument();
    expect(screen.getByText("Etat : ready")).toBeInTheDocument();
    expect(screen.getByText("Probleme : aucun")).toBeInTheDocument();
  });
});
