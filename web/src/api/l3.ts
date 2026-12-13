/**
 * Routes L3 de l'API : personnel et audit (A-ADM-02, A-ADM-04), avis et suggestions (A-CAT-05, 06),
 * vie privée (A-PRV-02, 03) et annulation de commande (A-ORD-09).
 */
import type { ProductSummary } from "./catalog";
import { ApiError, buildUrl, getJson, getJsonAuth, sendJson } from "./client";
import type { OrderDetail, Page } from "./orders";

export type StaffRole = "clerk" | "manager" | "admin";

export interface StaffMember {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  language: "fr" | "en";
  role: StaffRole;
  store_ids: string[];
  is_active: boolean;
  mfa_enabled: boolean;
  last_login_at: string | null;
  created_at: string;
}

export interface StaffInput {
  email: string;
  first_name: string;
  last_name: string;
  language: "fr" | "en";
  role: StaffRole;
  store_ids: string[];
}

export interface AuditEvent {
  id: string;
  action: string;
  actor_id: string | null;
  actor_name: string | null;
  target_type: string;
  target_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export interface Review {
  id: string;
  rating: number;
  title: string;
  body: string;
  language: string;
  author: string;
  created_at: string;
}

export interface ReviewPage extends Page<Review> {
  average_rating: number | null;
  review_count: number;
}

export interface ModerationReview extends Review {
  product_id: string;
  sku: string;
  status: "pending" | "approved" | "rejected";
}

export const STAFF_PER_PAGE = 20;

export const staffApi = {
  list: (
    token: string,
    params: { page: number; q?: string; is_active?: boolean },
  ) =>
    getJsonAuth<Page<StaffMember>>("/admin/staff", token, {
      ...params,
      size: STAFF_PER_PAGE,
    }),
  create: (token: string, input: StaffInput) =>
    sendJson<StaffMember>("/admin/staff", input, { token }),
  update: (
    token: string,
    id: string,
    patch: Partial<Pick<StaffInput, "role" | "store_ids">>,
  ) =>
    sendJson<StaffMember>(`/admin/staff/${id}`, patch, {
      method: "PATCH",
      token,
    }),
  setActive: (token: string, id: string, active: boolean) =>
    sendJson<StaffMember>(
      `/admin/staff/${id}/${active ? "reactivate" : "deactivate"}`,
      undefined,
      { token },
    ),
  invite: (token: string, id: string) =>
    sendJson<void>(`/admin/staff/${id}/invite`, undefined, { token }),
};

export const auditApi = {
  list: (
    token: string,
    params: { page: number; action?: string; since?: string; until?: string },
  ) =>
    getJsonAuth<Page<AuditEvent>>("/admin/audit", token, {
      ...params,
      size: 25,
    }),
};

export const reviewApi = {
  forProduct: (productId: string, page = 1, signal?: AbortSignal) =>
    getJson<ReviewPage>(
      `/products/${productId}/reviews`,
      { page, size: 5 },
      signal,
    ),
  related: (productId: string, signal?: AbortSignal) =>
    getJson<(ProductSummary & { support: number })[]>(
      `/products/${productId}/related`,
      {},
      signal,
    ),
  submit: (
    token: string,
    productId: string,
    review: { rating: number; title: string; body: string; language: string },
  ) => sendJson<Review>(`/products/${productId}/reviews`, review, { token }),
  queue: (token: string, status: string, page: number) =>
    getJsonAuth<Page<ModerationReview>>("/admin/reviews", token, {
      status,
      page,
      size: 20,
    }),
  moderate: (token: string, id: string, approve: boolean) =>
    sendJson<ModerationReview>(
      `/admin/reviews/${id}/${approve ? "approve" : "reject"}`,
      undefined,
      { token },
    ),
};

export const privacyApi = {
  /** Télécharge l'export JSON (A-PRV-02) sans le garder ailleurs qu'en mémoire. */
  async exportData(token: string): Promise<Blob> {
    let response: Response;
    try {
      response = await fetch(buildUrl("/auth/me/export"), {
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${token}`,
        },
        credentials: "same-origin",
      });
    } catch {
      throw new ApiError(0, "network_error", "API injoignable");
    }
    if (!response.ok)
      throw new ApiError(response.status, `http_${response.status}`, "export");
    return await response.blob();
  },
  deleteAccount: (token: string, password: string) =>
    sendJson<void>(
      "/auth/me/delete-request",
      { password, confirm: true },
      { token },
    ),
};

export const cancelOrder = (token: string, orderId: string) =>
  sendJson<OrderDetail>(`/orders/${orderId}/cancel`, undefined, { token });

// --- Administration : import CSV (A-ADM-06), promotions (A-ORD-10), documents RAG (A-ADM-05) ---
export interface ImportReport {
  dry_run: boolean;
  valid: boolean;
  rows: number;
  created: number;
  updated: number;
  errors: { line: number; field: string; message: string }[];
}

export async function importProducts(
  token: string,
  file: File,
  dryRun: boolean,
): Promise<ImportReport> {
  let response: Response;
  try {
    response = await fetch(
      buildUrl("/admin/products/import", { dry_run: dryRun }),
      {
        method: "POST",
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${token}`,
          "Content-Type": "text/csv",
        },
        body: file,
        credentials: "same-origin",
      },
    );
  } catch {
    throw new ApiError(0, "network_error", "API injoignable");
  }
  const body: unknown = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = (body as { detail?: { code?: string; message?: string } })
      .detail;
    throw new ApiError(
      response.status,
      detail?.code ?? `http_${response.status}`,
      detail?.message ?? "",
    );
  }
  return body as ImportReport;
}

export interface PromoCode {
  id: string;
  code: string;
  percent_bps: number | null;
  discount_cents: number | null;
  starts_at: string;
  ends_at: string;
  max_uses: number | null;
  used_count: number;
  is_active: boolean;
}

export const promoApi = {
  codes: (token: string) =>
    getJsonAuth<PromoCode[]>("/admin/promo-codes", token),
  createCode: (
    token: string,
    body: Omit<PromoCode, "id" | "used_count" | "is_active">,
  ) => sendJson<PromoCode>("/admin/promo-codes", body, { token }),
  deactivate: (token: string, id: string) =>
    sendJson<PromoCode>(`/admin/promo-codes/${id}/deactivate`, undefined, {
      token,
    }),
};

export interface RagDocument {
  id: string;
  source_path: string;
  title: string;
  language: string;
  category: string;
  version: string;
  document_date: string;
  embedding_model: string;
  chunk_count: number;
}

export const ragAdminApi = {
  list: (token: string) =>
    getJsonAuth<RagDocument[]>("/admin/rag/documents", token),
  upsert: (token: string, source_path: string, markdown: string) =>
    sendJson<{ outcome: string; document: RagDocument }>(
      "/admin/rag/documents",
      { source_path, markdown },
      { method: "PUT", token },
    ),
  remove: (token: string, id: string) =>
    sendJson<void>(`/admin/rag/documents/${id}`, undefined, {
      method: "DELETE",
      token,
    }),
};
