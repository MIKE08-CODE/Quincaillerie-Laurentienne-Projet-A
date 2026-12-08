import { API_URL } from "../config";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export type QueryValue = string | number | undefined | null;

export function buildUrl(
  path: string,
  params: Record<string, QueryValue> = {},
  base = API_URL,
): string {
  const parts = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(
      ([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`,
    );
  return `${base}${path}${parts.length ? `?${parts.join("&")}` : ""}`;
}

/**
 * Délai maximal d'une requête. L'offre gratuite de Render met l'API en veille après 15 minutes
 * d'inactivité; son réveil prend jusqu'à une minute environ : un délai plus court ferait échouer le
 * premier chargement (« API injoignable ») alors que l'API répond quelques secondes plus tard.
 */
export const API_TIMEOUT_MS = 60_000;

export interface RequestOptions {
  method?: string;
  params?: Record<string, QueryValue>;
  body?: unknown;
  token?: string | null;
  idempotencyKey?: string;
  timeoutMs?: number;
}

/** Requête JSON avec délai maximal : une API injoignable donne une erreur claire au lieu d'attendre. */
export async function request<T>(
  path: string,
  {
    method = "GET",
    params = {},
    body,
    token,
    idempotencyKey,
    timeoutMs = API_TIMEOUT_MS,
  }: RequestOptions = {},
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const headers: Record<string, string> = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
  let response: Response;
  try {
    response = await fetch(buildUrl(path, params), {
      method,
      headers,
      signal: controller.signal,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "network_error", "API injoignable");
  } finally {
    clearTimeout(timer);
  }
  if (response.status === 204) return undefined as T;
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    // corps non JSON
  }
  if (!response.ok) {
    const code =
      (payload as { detail?: { code?: string } } | null)?.detail?.code ??
      `http_${response.status}`;
    throw new ApiError(response.status, code, code);
  }
  return payload as T;
}

export function getJson<T>(
  path: string,
  params: Record<string, QueryValue> = {},
  timeoutMs = API_TIMEOUT_MS,
): Promise<T> {
  return request<T>(path, { params, timeoutMs });
}

export function postJson<T>(path: string, body: unknown): Promise<T> {
  return request<T>(path, { method: "POST", body });
}
