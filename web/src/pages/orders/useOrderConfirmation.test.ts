import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "../../api/client";
import { getOrder, type OrderDetail } from "../../api/orders";
import { useOrderConfirmation } from "./useOrderConfirmation";

vi.mock("../../api/orders", () => ({ getOrder: vi.fn() }));

const pending = { id: "order-1", status: "pending_payment" } as OrderDetail;
const paid: OrderDetail = { ...pending, status: "paid" };

describe("confirmation du paiement", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.resetAllMocks();
    vi.useRealTimers();
  });

  it("reprend après une panne et arrête les lectures au statut confirmé", async () => {
    vi.mocked(getOrder).mockRejectedValueOnce(
      new ApiError(503, "unavailable", "API"),
    );
    vi.mocked(getOrder).mockResolvedValueOnce(paid);
    const { result } = renderHook(() =>
      useOrderConfirmation("access", pending),
    );

    await act(() => vi.advanceTimersByTimeAsync(2_000));
    expect(result.current?.kind).toBe("retrying");
    await act(() => vi.advanceTimersByTimeAsync(2_000));
    expect(result.current).toEqual({ kind: "confirmed", order: paid });
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(getOrder).toHaveBeenCalledTimes(2);
  });

  it("borne l’attente et annule la lecture encore en cours", async () => {
    vi.mocked(getOrder).mockImplementation(() => new Promise(() => {}));
    const { result } = renderHook(() =>
      useOrderConfirmation("access", pending),
    );

    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(result.current?.kind).toBe("timed_out");
    expect(getOrder).toHaveBeenCalledTimes(1);
    expect(vi.mocked(getOrder).mock.calls[0]?.[2]?.aborted).toBe(true);
  });

  it("arrête les lectures sur un refus d?accès", async () => {
    vi.mocked(getOrder).mockRejectedValueOnce(
      new ApiError(403, "forbidden", "API"),
    );
    const { result } = renderHook(() =>
      useOrderConfirmation("access", pending),
    );

    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(result.current?.kind).toBe("stopped");
    expect(getOrder).toHaveBeenCalledTimes(1);
  });

  it("annule la lecture quand la commande change", async () => {
    vi.mocked(getOrder).mockImplementation(() => new Promise(() => {}));
    const { result, rerender } = renderHook(
      ({ order }) => useOrderConfirmation("access", order),
      { initialProps: { order: pending } },
    );
    await act(() => vi.advanceTimersByTimeAsync(2_000));
    rerender({ order: { ...paid, id: "another-order" } });
    expect(vi.mocked(getOrder).mock.calls[0]?.[2]?.aborted).toBe(true);
    expect(result.current).toBeNull();
  });
});
