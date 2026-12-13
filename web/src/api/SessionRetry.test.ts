import { afterEach, describe, expect, it, vi } from "vitest";
import { registerSessionRefresh, sendJson } from "./client";

function failure(status = 401, code = "invalid_token") {
  return Response.json({ detail: { code, message: "Refus" } }, { status });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("securite du renouvellement HTTP", () => {
  it.each([
    [403, "forbidden"],
    [401, "invalid_credentials"],
  ])("ne renouvelle pas sur HTTP %s / %s", async (status, code) => {
    const refresh = vi.fn(async () => "nouveau");
    const unregister = registerSessionRefresh(refresh);
    const fetchMock = vi.fn(async () => failure(status, code));
    vi.stubGlobal("fetch", fetchMock);

    try {
      await expect(
        sendJson("/cart/items", {}, { token: "ancien" }),
      ).rejects.toMatchObject({ status, code });

      expect(refresh).not.toHaveBeenCalled();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      unregister();
    }
  });

  it("ne repete jamais une erreur reseau", async () => {
    const refresh = vi.fn(async () => "nouveau");
    const unregister = registerSessionRefresh(refresh);
    const fetchMock = vi.fn(async () => {
      throw new TypeError("Network error");
    });
    vi.stubGlobal("fetch", fetchMock);

    try {
      await expect(
        sendJson("/cart/items", {}, { token: "ancien" }),
      ).rejects.toMatchObject({ code: "network_error" });

      expect(refresh).not.toHaveBeenCalled();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      unregister();
    }
  });

  it("ne repete pas le checkout", async () => {
    const refresh = vi.fn(async () => "nouveau");
    const unregister = registerSessionRefresh(refresh);
    const fetchMock = vi.fn(async () => failure());
    vi.stubGlobal("fetch", fetchMock);

    try {
      await expect(
        sendJson(
          "/cart/checkout",
          {},
          { token: "ancien", idempotencyKey: "checkout-1" },
        ),
      ).rejects.toMatchObject({ status: 401 });

      expect(refresh).not.toHaveBeenCalled();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      unregister();
    }
  });

  it("ne boucle pas si le nouveau jeton est refuse", async () => {
    const refresh = vi.fn(async () => "nouveau");
    const unregister = registerSessionRefresh(refresh);
    const fetchMock = vi.fn(async () => failure());
    vi.stubGlobal("fetch", fetchMock);

    try {
      await expect(
        sendJson("/cart/items", {}, { token: "ancien" }),
      ).rejects.toMatchObject({ status: 401 });

      expect(refresh).toHaveBeenCalledTimes(1);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    } finally {
      unregister();
    }
  });

  it("ne repete rien si le renouvellement echoue", async () => {
    const refresh = vi.fn(async () => null);
    const unregister = registerSessionRefresh(refresh);
    const fetchMock = vi.fn(async () => failure());
    vi.stubGlobal("fetch", fetchMock);

    try {
      await expect(
        sendJson("/cart/items", {}, { token: "ancien" }),
      ).rejects.toMatchObject({ status: 401 });

      expect(refresh).toHaveBeenCalledTimes(1);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      unregister();
    }
  });
});
