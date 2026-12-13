import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { cartApi } from "../api/cart";
import { AuthProvider, useAuth } from "./AuthContext";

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

function Probe() {
  const { token } = useAuth();

  return (
    <>
      <p>{token ?? "aucun"}</p>
      <button
        type="button"
        disabled={!token}
        onClick={() => {
          if (token) {
            void cartApi.add(token, "product-1").catch(() => undefined);
          }
        }}
      >
        Ajouter
      </button>
    </>
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("renouvellement de session Web", () => {
  it("renouvelle un jeton refuse et ajoute le produit une seule fois", async () => {
    const calls = {
      refresh: 0,
      rejected: 0,
      added: 0,
    };

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input), "http://localhost");
        const route = `${init?.method ?? "GET"} ${url.pathname}`;
        const authorization = new Headers(init?.headers).get("Authorization");

        if (route === "POST /api/v1/auth/refresh") {
          calls.refresh += 1;

          return Response.json({
            access_token: `jeton-${calls.refresh}`,
            token_type: "bearer",
            expires_in: 900,
          });
        }

        if (route === "GET /api/v1/auth/me") {
          return Response.json(me);
        }

        if (route === "POST /api/v1/cart/items") {
          if (authorization === "Bearer jeton-1") {
            calls.rejected += 1;

            return Response.json(
              {
                detail: {
                  code: "invalid_token",
                  message: "Jeton invalide ou expire.",
                },
              },
              { status: 401 },
            );
          }

          if (authorization === "Bearer jeton-2") {
            calls.added += 1;

            return Response.json({
              store_id: "store-1",
              items: [
                {
                  id: "line-1",
                  product_id: "product-1",
                  name_fr: "Produit de recette",
                  name_en: "Test product",
                  quantity: 1,
                  line_total_cents: 999,
                  unavailable_reason: null,
                },
              ],
              subtotal_cents: 999,
              has_unavailable_items: false,
            });
          }
        }

        return Response.json(
          { detail: { code: "not_found", message: "x" } },
          { status: 404 },
        );
      }),
    );

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );

    expect(await screen.findByText("jeton-1")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Ajouter" }));

    expect(calls.rejected).toBe(1);

    expect(await screen.findByText("jeton-2")).toBeInTheDocument();

    expect(calls.refresh).toBe(2);
    expect(calls.added).toBe(1);
  });
});
