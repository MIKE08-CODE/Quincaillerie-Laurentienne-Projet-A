import { useEffect, useState } from "react";

import { ApiError } from "../../api/client";
import { getOrder, type OrderDetail } from "../../api/orders";

const POLL_INTERVAL_MS = 2_000;
const REQUEST_TIMEOUT_MS = 8_000;
const CONFIRMATION_TIMEOUT_MS = 60_000;

type Confirmation =
  | { kind: "retrying" | "stopped" | "timed_out" }
  | { kind: "confirmed"; order: OrderDetail };

export function useOrderConfirmation(
  token: string | null,
  order: OrderDetail | null,
) {
  const [latest, setLatest] = useState<{
    token: string;
    order: OrderDetail;
    confirmation: Confirmation;
  } | null>(null);

  useEffect(() => {
    if (!token || order?.status !== "pending_payment") return;

    const controller = new AbortController();
    const report = (confirmation: Confirmation) =>
      setLatest({ token, order, confirmation });
    const deadline = window.setTimeout(() => {
      controller.abort();
      window.clearTimeout(next);
      report({ kind: "timed_out" });
    }, CONFIRMATION_TIMEOUT_MS);

    const tokenForOrder = token;
    const orderId = order.id;

    async function poll() {
      try {
        const updated = await getOrder(
          tokenForOrder,
          orderId,
          AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          ]),
        );
        if (controller.signal.aborted) return;
        if (updated.status !== "pending_payment") {
          window.clearTimeout(deadline);
          report({ kind: "confirmed", order: updated });
          return;
        }
        setLatest(null);
      } catch (error) {
        if (controller.signal.aborted) return;
        if (
          error instanceof ApiError &&
          error.status >= 400 &&
          error.status < 500 &&
          error.status !== 408 &&
          error.status !== 429
        ) {
          window.clearTimeout(deadline);
          report({ kind: "stopped" });
          return;
        }
        report({ kind: "retrying" });
      }
      next = window.setTimeout(() => void poll(), POLL_INTERVAL_MS);
    }

    let next = window.setTimeout(() => void poll(), POLL_INTERVAL_MS);
    return () => {
      controller.abort();
      window.clearTimeout(next);
      window.clearTimeout(deadline);
    };
  }, [token, order]);

  return latest && latest.order === order && latest.token === token
    ? latest.confirmation
    : null;
}
