import { afterEach, expect, it, vi } from "vitest";

import { cartApi } from "./cart";
import { registerSessionRefresh } from "./client";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("ne renouvelle ni ne rejoue automatiquement le checkout", async () => {
  const refresh = vi.fn(async () => "jeton-neuf");
  const unregister = registerSessionRefresh(refresh);

  const fetchMock = vi.fn(async () =>
    Response.json(
      { detail: { code: "invalid_token", message: "Expired" } },
      { status: 401 },
    ),
  );

  vi.stubGlobal("fetch", fetchMock);

  try {
    await expect(
      cartApi.checkout("jeton-expire", "recette-checkout"),
    ).rejects.toMatchObject({
      status: 401,
      code: "invalid_token",
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(refresh).not.toHaveBeenCalled();
  } finally {
    unregister();
  }
});
