import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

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

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("restauration concurrente de session", () => {
  it("ne reactive pas une session apres une deconnexion", async () => {
    let refreshes = 0;
    let logouts = 0;
    let profiles = 0;

    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input), "http://localhost");
        const route = `${init?.method ?? "GET"} ${url.pathname}`;

        if (route === "POST /api/v1/auth/refresh") {
          refreshes += 1;
          await gate;
          return Response.json({
            access_token: "jeton-restaure",
            expires_in: 900,
            token_type: "bearer",
          });
        }

        if (route === "POST /api/v1/auth/logout") {
          logouts += 1;
          return new Response(null, { status: 204 });
        }

        if (route === "GET /api/v1/auth/me") {
          profiles += 1;
          return Response.json(me);
        }

        return Response.json({}, { status: 404 });
      }),
    );

    let logoutTask: Promise<void> | undefined;

    function Probe() {
      const { token, ready, signOut } = useAuth();

      return (
        <>
          <p>Jeton : {token ?? "aucun"}</p>
          <p>Etat : {ready ? "pret" : "initialisation"}</p>
          <button
            type="button"
            onClick={() => {
              logoutTask = signOut();
            }}
          >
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

    await waitFor(() => expect(refreshes).toBe(1));

    await act(async () => {
      screen.getByRole("button", { name: "Deconnexion" }).click();
      release();
      await logoutTask;
    });

    await screen.findByText("Etat : pret");

    expect(logouts).toBe(1);
    expect(refreshes).toBe(1);
    expect(screen.getByText("Jeton : aucun")).toBeInTheDocument();
    expect(
      screen.queryByText("Jeton : jeton-restaure"),
    ).not.toBeInTheDocument();
    expect(profiles).toBe(0);
  });
});
