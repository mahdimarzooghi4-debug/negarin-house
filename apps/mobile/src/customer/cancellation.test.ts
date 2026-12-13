import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../api/client", () => ({ apiJson: vi.fn() }));
import { apiJson } from "../api/client";
import { canCancelReservation, cancelReservation } from "./cancellation";
import { parseCustomerOrder } from "./orders";
const id = "00000000-0000-4000-8000-000000000001";
const productId = "00000000-0000-4000-8000-000000000002";
const raw = { id, status: "reserved", paymentStatus: "unpaid", version: 3, createdAt: "2026-10-04T10:00:00.000Z", reservedUntil: "2026-10-04T10:30:00.000Z", subtotalToman: "120000", shippingAddress: { recipientName: "گیرنده", recipientPhone: "+989121234567", province: "تهران", city: "تهران", postalCode: "0123456789", fullAddress: "نشانی آزمون" }, preparation: [], items: [{ productId, title: "اثر", quantity: 2, unitPriceToman: "60000", lineSubtotalToman: "120000", imageIds: [] }] };
const previous = parseCustomerOrder(raw)!;
const cancelled = { ...raw, status: "cancelled", version: 4 };
const expired = { ...raw, status: "expired", version: 4 };
const endpoint = "/api/v1/customer/orders/" + id;
const writes = () => vi.mocked(apiJson).mock.calls.filter(([path]) => path.endsWith("/cancel"));
beforeEach(() => vi.mocked(apiJson).mockReset());
describe("native reservation cancellation", () => {
  it("only exposes cancellation for a valid unpaid reserved order", async () => {
    expect(canCancelReservation(previous)).toBe(true);
    for (const order of [{ ...previous, status: "placed" as const }, { ...previous, status: "expired" as const }, { ...previous, status: "cancelled" as const }, { ...previous, paymentStatus: "reconciliation_required" as const }, { ...previous, paymentStatus: "paid" as const }, { ...previous, version: 2147483647 }]) {
      expect(canCancelReservation(order)).toBe(false);
      await expect(cancelReservation("token", order)).rejects.toThrow();
    }
    expect(apiJson).not.toHaveBeenCalled();
  });
  it("checks the exact order, posts the confirmed revision and independently verifies the result", async () => {
    vi.mocked(apiJson).mockResolvedValueOnce(raw).mockResolvedValueOnce(cancelled).mockResolvedValueOnce(cancelled);
    expect(await cancelReservation("token", previous)).toMatchObject({ kind: "confirmed", order: { id, status: "cancelled", version: 4 } });
    expect(apiJson).toHaveBeenNthCalledWith(1, endpoint, "token", { signal: undefined });
    expect(apiJson).toHaveBeenNthCalledWith(2, endpoint + "/cancel", "token", { method: "POST", body: JSON.stringify({ version: 3 }) });
    expect(apiJson).toHaveBeenNthCalledWith(3, endpoint, "token", { signal: undefined });
  });
  it("reports an already expired or cancelled reservation without a POST", async () => {
    for (const order of [expired, cancelled]) {
      vi.mocked(apiJson).mockResolvedValueOnce(order);
      expect(await cancelReservation("token", previous)).toMatchObject({ kind: "already-released", order: { status: order.status } });
    }
    expect(writes()).toHaveLength(0);
  });
  it("accepts server-determined expiry racing with cancellation, never invents cancellation", async () => {
    vi.mocked(apiJson).mockResolvedValueOnce(raw).mockResolvedValueOnce(expired).mockResolvedValueOnce(expired);
    expect(await cancelReservation("token", previous)).toMatchObject({ kind: "confirmed", order: { status: "expired" } });
    expect(writes()).toHaveLength(1);
  });
  it("rejects a changed revision, payment state, or immutable snapshot before posting", async () => {
    for (const order of [{ ...raw, version: 4 }, { ...raw, paymentStatus: "reconciliation_required" }, { ...raw, shippingAddress: { ...raw.shippingAddress, city: "قم" } }]) {
      vi.mocked(apiJson).mockResolvedValueOnce(order);
      await expect(cancelReservation("token", previous)).rejects.toThrow();
    }
    expect(writes()).toHaveLength(0);
  });
  it("rejects malformed, other-order, nonterminal or nonadvancing acknowledgements", async () => {
    for (const order of [null, { ...cancelled, id: productId }, raw, { ...cancelled, version: 3 }]) {
      vi.mocked(apiJson).mockResolvedValueOnce(raw).mockResolvedValueOnce(order);
      await expect(cancelReservation("token", previous)).rejects.toThrow();
    }
    expect(writes()).toHaveLength(4);
  });
  it("rejects contradictory readback and does not replay an uncertain POST", async () => {
    vi.mocked(apiJson).mockResolvedValueOnce(raw).mockResolvedValueOnce(cancelled).mockResolvedValueOnce(expired);
    await expect(cancelReservation("token", previous)).rejects.toThrow();
    vi.mocked(apiJson).mockResolvedValueOnce(raw).mockRejectedValueOnce(new Error("network lost"));
    await expect(cancelReservation("token", previous)).rejects.toThrow("network lost");
    expect(writes()).toHaveLength(2);
    vi.mocked(apiJson).mockResolvedValueOnce(cancelled);
    expect(await cancelReservation("token", previous)).toMatchObject({ kind: "already-released" });
    expect(writes()).toHaveLength(2);
  });
  it("blocks simultaneous local cancellation and abort before dispatch", async () => {
    const controller = new AbortController();
    vi.mocked(apiJson).mockImplementationOnce(async () => { controller.abort(); return raw; });
    const first = cancelReservation("token", previous, controller.signal);
    await expect(cancelReservation("token", previous)).rejects.toThrow();
    await expect(first).rejects.toThrow();
    expect(writes()).toHaveLength(0);
  });
});
