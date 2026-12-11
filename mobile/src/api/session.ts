/**
 * Session native du client (A-AUTH-02) : le jeton d'accès reste en mémoire, seul le jeton de
 * rafraîchissement est conservé, dans le stockage sécurisé de l'appareil (Keychain / Keystore).
 */
import * as SecureStore from "expo-secure-store";

import type { Language } from "../i18n";
import { ApiError, postJson, request } from "./client";

type Tokens = {
  access_token: string;
  refresh_token?: string | null;
  mfa_setup_required?: boolean;
};
type Challenge = { mfa_required: true; mfa_token: string };

export type User = {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  language: Language;
  role: string;
  is_email_verified: boolean;
  marketing_opt_in: boolean;
};

export type RegisterInput = {
  email: string;
  password: string;
  first_name: string;
  last_name: string;
  language: Language;
  accept_privacy_policy: true;
  marketing_opt_in: boolean;
};

export type ProfileInput = Partial<
  Pick<User, "first_name" | "last_name" | "language" | "marketing_opt_in">
>;

const sessionKey = "ql-customer-refresh";
let accessToken: string | null = null;
let refreshToken: string | null = null;
let refreshing: Promise<void> | null = null;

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
  idempotencyKey?: string,
): Promise<T> {
  if (!accessToken) await refresh();
  const attemptedToken = accessToken;
  try {
    return await request<T>(path, {
      method,
      body,
      token: attemptedToken,
      idempotencyKey,
    });
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) throw error;
    if (attemptedToken === accessToken) await refresh();
    return request<T>(path, {
      method,
      body,
      token: accessToken,
      idempotencyKey,
    });
  }
}

/** L'application est réservée aux clients : un compte du personnel est déconnecté aussitôt. */
async function customer(): Promise<User> {
  const me = await signedRequest<User>("/auth/me");
  if (me.role !== "client") {
    await nativeSession.logout().catch(() => undefined);
    throw new ApiError(403, "insufficient_role", "Compte client requis");
  }
  return me;
}

export const nativeSession = {
  restore: async (): Promise<User | null> => {
    if (!(await SecureStore.isAvailableAsync())) return null;
    if (!(await SecureStore.getItemAsync(sessionKey))) return null;
    return customer();
  },
  login: async (email: string, password: string): Promise<User | Challenge> => {
    const result = await request<Tokens | Challenge>("/auth/login", {
      method: "POST",
      body: { email, password, client: "native" },
    });
    if ("mfa_token" in result) return result;
    await keep(result);
    return customer();
  },
  verify: async (mfaToken: string, code: string): Promise<User> => {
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
    if (token) {
      await request("/auth/logout", {
        method: "POST",
        body: { refresh_token: token },
      }).catch(() => undefined);
    }
  },
  updateProfile: (changes: ProfileInput) =>
    signedRequest<User>("/auth/me", "PATCH", changes),
  /** Loi 25 : copie de mes renseignements (A-PRV-02). */
  exportData: () => signedRequest<Record<string, unknown>>("/auth/me/export"),
  /** Loi 25 : suppression définitive du compte (A-PRV-03). */
  deleteAccount: (password: string) =>
    signedRequest<void>("/auth/me/delete-request", "POST", {
      password,
      confirm: true,
    }),
};

/** Routes publiques du compte : réponse identique que le compte existe ou non (anti-énumération). */
export const accountApi = {
  register: (input: RegisterInput) =>
    postJson<{ message: string }>("/auth/register", input),
  resendVerification: (email: string) =>
    postJson<{ message: string }>("/auth/verify-email/resend", { email }),
  forgotPassword: (email: string) =>
    postJson<{ message: string }>("/auth/password/forgot", { email }),
};
