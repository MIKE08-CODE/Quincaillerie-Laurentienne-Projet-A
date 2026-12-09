import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AuthProvider, useAuth } from "./AuthContext";

const me = {
  id: "u1",
  email: "marie@example.com",
  first_name: "Marie",
  last_name: "Gagnon",
  language: "fr",
  role: "client",
  is_email_verified: true,
  mfa_enabled: false,
  store_ids: [],
};

/** Faux serveur : compte les appels à /auth/refresh, dont la réponse est retardée. */
function mockServer() {
  const calls = { refresh: 0 };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), "http://localhost");
      const route = `${init?.method ?? "GET"} ${url.pathname}`;
      if (route === "POST /api/v1/auth/refresh") {
        calls.refresh += 1;
        await new Promise((resolve) => setTimeout(resolve, 20));
        return Response.json({
          access_token: `jeton-${calls.refresh}`,
          token_type: "bearer",
          expires_in: 900,
        });
      }
      if (route === "GET /api/v1/auth/me") return Response.json(me);
      return Response.json(
        { detail: { code: "not_found", message: "x" } },
        { status: 404 },
      );
    }),
  );
  return calls;
}

/** Deux restaurations simultanées, comme deux effets montés en même temps. */
function Probe() {
  const { restore, token } = useAuth();
  const restoreTwice = () => {
    void restore();
    void restore();
  };
  return (
    <>
      <button type="button" onClick={restoreTwice}>
        Restaurer
      </button>
      <button type="button" onClick={() => void restore()}>
        Restaurer encore
      </button>
      <p>{token ?? "aucun"}</p>
    </>
  );
}

afterEach(() => vi.unstubAllGlobals());

describe("restauration de session (A-AUTH-02)", () => {
  it("n'envoie qu'un seul /auth/refresh pour des restaurations simultanées", async () => {
    const calls = mockServer();
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Restaurer" }));
    expect(await screen.findByText("jeton-1")).toBeInTheDocument();
    expect(calls.refresh).toBe(1);
  });

  it("permet une nouvelle restauration une fois la précédente terminée", async () => {
    const calls = mockServer();
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Restaurer" }));
    expect(await screen.findByText("jeton-1")).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Restaurer encore" }),
    );
    await waitFor(() => expect(calls.refresh).toBe(2));
    expect(await screen.findByText("jeton-2")).toBeInTheDocument();
  });
});
