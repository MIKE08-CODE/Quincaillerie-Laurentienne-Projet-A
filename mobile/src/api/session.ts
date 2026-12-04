import * as SecureStore from "expo-secure-store";

import { ApiError, buildUrl } from "./client";

type Tokens = {
  access_token: string;
  refresh_token?: string;
  mfa_setup_required?: boolean;
};
type Challenge = { mfa_token: string };
export type Customer = { id: string; role: string; first_name: string };

const sessionKey = "ql-customer-refresh";
let accessToken: string | null = null;
let refreshToken: string | null = null;
let refreshing: Promise<void> | null = null;

async function request<T>(
  path: string,
  {
    method = "GET",
    body,
    token,
    checkoutKey,
  }: {
    method?: string;
    body?: unknown;
    token?: string | null;
    checkoutKey?: string;
  } = {},
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60_000);
  try {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (token) headers.Authorization = `Bearer ${token}`;
    if (checkoutKey) headers["Idempotency-Key"] = checkoutKey;
    const result = await fetch(buildUrl(path), {
      method,
      headers,
      signal: controller.signal,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (result.status === 204) return undefined as T;
    const payload = await result.json();
    if (!result.ok)
      throw new ApiError(
        result.status,
        payload?.detail?.code ?? "request_failed",
        "Requête refusée",
      );
    return payload as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(0, "network_error", "API injoignable");
  } finally {
    clearTimeout(timer);
  }
}

async function keep(tokens: Tokens) {
  if (!tokens.refresh_token || tokens.mfa_setup_required) {
    throw new ApiError(
      403,
      "session_incomplete",
      "Session native indisponible",
    );
  }
  if (!(await SecureStore.isAvailableAsync())) {
    throw new ApiError(
      503,
      "secure_storage_unavailable",
      "Stockage sécurisé indisponible",
    );
  }
  await SecureStore.setItemAsync(sessionKey, tokens.refresh_token, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
  refreshToken = tokens.refresh_token;
  accessToken = tokens.access_token;
}

async function refresh() {
  refreshing ??= (async () => {
    refreshToken ??= await SecureStore.getItemAsync(sessionKey);
    if (!refreshToken)
      throw new ApiError(401, "session_missing", "Connexion requise");
    await keep(
      await request<Tokens>("/auth/refresh", {
        method: "POST",
        body: { refresh_token: refreshToken },
      }),
    );
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

export async function signedRequest<T>(
  path: string,
  method = "GET",
  body?: unknown,
  checkoutKey?: string,
): Promise<T> {
  if (!accessToken) await refresh();
  const attemptedToken = accessToken;
  try {
    return await request<T>(path, {
      method,
      body,
      token: attemptedToken,
      checkoutKey,
    });
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) throw error;
    if (attemptedToken === accessToken) await refresh();
    return request<T>(path, { method, body, token: accessToken, checkoutKey });
  }
}

async function customer(): Promise<Customer> {
  const me = await signedRequest<Customer>("/auth/me");
  if (me.role !== "client") {
    await nativeSession.logout();
    throw new ApiError(403, "insufficient_role", "Compte client requis");
  }
  return me;
}

export const nativeSession = {
  restore: async () => {
    if (!(await SecureStore.isAvailableAsync())) return null;
    if (!(await SecureStore.getItemAsync(sessionKey))) return null;
    return customer();
  },
  login: async (email: string, password: string) => {
    const result = await request<Tokens | Challenge>("/auth/login", {
      method: "POST",
      body: { email, password, client: "native" },
    });
    if ("mfa_token" in result) return result;
    await keep(result);
    return customer();
  },
  verify: async (mfaToken: string, code: string) => {
    await keep(
      await request<Tokens>("/auth/mfa/verify", {
        method: "POST",
        body: { mfa_token: mfaToken, code, client: "native" },
      }),
    );
    return customer();
  },
  logout: async () => {
    if (refreshing) await refreshing.catch(() => undefined);
    const token = refreshToken ?? (await SecureStore.getItemAsync(sessionKey));
    accessToken = null;
    refreshToken = null;
    await SecureStore.deleteItemAsync(sessionKey);
    if (token)
      await request("/auth/logout", {
        method: "POST",
        body: { refresh_token: token },
      });
  },
};
