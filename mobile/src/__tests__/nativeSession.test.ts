import * as SecureStore from "expo-secure-store";

import { nativeSession } from "../api/session";

jest.mock("expo-secure-store", () => ({
  isAvailableAsync: jest.fn(async () => true),
  setItemAsync: jest.fn(async () => undefined),
  getItemAsync: jest.fn(async () => null),
  deleteItemAsync: jest.fn(async () => undefined),
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: "this-device-only",
}));

function json(body: unknown) {
  return { ok: true, status: 200, json: async () => body } as Response;
}

it("demande une session native et ne persiste que le jeton de rafraîchissement", async () => {
  const original = globalThis.fetch;
  const fetchMock = jest
    .fn()
    .mockResolvedValueOnce(
      json({
        access_token: "acces-simule",
        refresh_token: "renouvellement-simule",
      }),
    )
    .mockResolvedValueOnce(
      json({ id: "u1", role: "client", first_name: "Marie" }),
    )
    .mockResolvedValueOnce({ ok: true, status: 204 });
  globalThis.fetch = fetchMock;
  try {
    const user = await nativeSession.login(
      "marie@example.invalid",
      "mot de passe de test",
    );
    expect(user).toMatchObject({ id: "u1", role: "client" });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({
      client: "native",
    });
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith(
      "ql-customer-refresh",
      "renouvellement-simule",
      {
        keychainAccessible: "this-device-only",
      },
    );
    expect(fetchMock.mock.calls[1][1].headers.Authorization).toBe(
      "Bearer acces-simule",
    );
    await nativeSession.logout();
    expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith(
      "ql-customer-refresh",
    );
  } finally {
    globalThis.fetch = original;
  }
});
