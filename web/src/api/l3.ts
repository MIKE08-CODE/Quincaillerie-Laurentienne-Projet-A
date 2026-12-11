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
