import { act, render, screen, waitFor } from "@testing-library/react";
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

function deferred() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

function invalidToken() {
  return Response.json(
    { detail: { code: "invalid_token", message: "Refus" } },
    { status: 401 },
  );
}

function setup(
  options: {
    differentUser?: boolean;
    rejectRefresh?: boolean;
    lateResponse?: boolean;
  } = {},
) {
  const gate = deferred();
  const late = deferred();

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

        if (calls.refresh > 1) {
          await gate.promise;

          if (options.rejectRefresh) return invalidToken();
        }

        return Response.json({
          access_token: `jeton-${calls.refresh}`,
          expires_in: 900,
          token_type: "bearer",
        });
      }

      if (route === "GET /api/v1/auth/me") {
        return Response.json(
          options.differentUser && authorization === "Bearer jeton-2"
            ? { ...me, id: "u2" }
            : me,
        );
      }

      if (route === "POST /api/v1/cart/items") {
        if (authorization === "Bearer jeton-1") {
          calls.rejected += 1;

          if (options.lateResponse && calls.rejected === 2) {
            await late.promise;
          }

          return invalidToken();
        }

        if (authorization === "Bearer jeton-2") {
          calls.added += 1;

          return Response.json({
            store_id: "store-1",
            items: [],
            subtotal_cents: 0,
            has_unavailable_items: false,
          });
        }
      }

      if (route === "POST /api/v1/auth/logout") {
        return new Response(null, { status: 204 });
      }

      return Response.json({}, { status: 404 });
    }),
  );

  function Probe() {
    const { token, signOut } = useAuth();
    return (
      <>
        <p>{token ?? "aucun"}</p>
        <button type="button" onClick={() => void signOut()}>
          Deconnexion
        </button>
      </>
    );
  }

  render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  );

  return { calls, gate, late };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("concurrence du renouvellement", () => {
  it("partage un seul renouvellement entre deux requetes", async () => {
    const { calls, gate } = setup();

    await screen.findByText("jeton-1");

    await act(async () => {
      const first = cartApi.add("jeton-1", "product-1");
      const second = cartApi.add("jeton-1", "product-2");
      const results = Promise.allSettled([first, second]);

      await waitFor(() => {
        expect(calls.rejected).toBe(2);
        expect(calls.refresh).toBe(2);
      });

      gate.release();

      expect((await results).map((r) => r.status)).toEqual([
        "fulfilled",
        "fulfilled",
      ]);
    });

    expect(calls.refresh).toBe(2);
    expect(calls.added).toBe(2);
    expect(await screen.findByText("jeton-2")).toBeInTheDocument();
  });

  it("refuse la repetition si le compte a change", async () => {
    const { calls, gate } = setup({ differentUser: true });

    await screen.findByText("jeton-1");

    await act(async () => {
      const result = Promise.allSettled([cartApi.add("jeton-1", "product-1")]);

      await waitFor(() => expect(calls.refresh).toBe(2));

      gate.release();

      expect((await result)[0].status).toBe("rejected");
    });

    expect(calls.added).toBe(0);
    expect(screen.queryByText("jeton-2")).not.toBeInTheDocument();
  });

  it("ne repete aucune mutation si le renouvellement est refuse", async () => {
    const { calls, gate } = setup({ rejectRefresh: true });

    await screen.findByText("jeton-1");

    await act(async () => {
      const result = Promise.allSettled([cartApi.add("jeton-1", "product-1")]);

      await waitFor(() => expect(calls.refresh).toBe(2));

      gate.release();

      expect((await result)[0].status).toBe("rejected");
    });

    expect(calls.refresh).toBe(2);
    expect(calls.added).toBe(0);
  });

  it("traite une reponse 401 tardive sans nouvelle rotation", async () => {
    const { calls, gate, late } = setup({ lateResponse: true });

    await screen.findByText("jeton-1");

    await act(async () => {
      const first = Promise.allSettled([cartApi.add("jeton-1", "product-1")]);

      const second = Promise.allSettled([cartApi.add("jeton-1", "product-2")]);

      await waitFor(() => {
        expect(calls.rejected).toBe(2);
        expect(calls.refresh).toBe(2);
      });

      gate.release();

      const firstResult = await first;

      late.release();

      const secondResult = await second;

      expect(firstResult[0].status).toBe("fulfilled");
      expect(secondResult[0].status).toBe("fulfilled");
    });

    expect(calls.refresh).toBe(2);
    expect(calls.added).toBe(2);
  });

  it("interdit toute repetition apres une deconnexion concurrente", async () => {
    const { calls, gate } = setup();

    await screen.findByText("jeton-1");

    await act(async () => {
      const result = Promise.allSettled([cartApi.add("jeton-1", "product-1")]);

      await waitFor(() => expect(calls.refresh).toBe(2));

      screen.getByRole("button", { name: "Deconnexion" }).click();

      gate.release();

      expect((await result)[0].status).toBe("rejected");
    });

    expect(await screen.findByText("aucun")).toBeInTheDocument();
    expect(screen.queryByText("jeton-2")).not.toBeInTheDocument();
    expect(calls.refresh).toBe(2);
    expect(calls.added).toBe(0);
  });
});
