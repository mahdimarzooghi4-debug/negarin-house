import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("./reservation-journal", () => ({
  readPendingReservation: vi.fn(),
  prepareReservation: vi.fn(),
  recoverReservation: vi.fn(),
  dispatchReservation: vi.fn()
}));
vi.mock("./checkout", () => ({ readCheckout: vi.fn() }));
import { readCheckout, type CheckoutSnapshot } from "./checkout";
import { readPendingReservation, prepareReservation, recoverReservation, dispatchReservation } from "./reservation-journal";
import { loadCheckoutEntry } from "./checkout-entry";

const command = { cartVersion: 3, addressBookVersion: 2, addressId: "00000000-0000-4000-8000-000000000003", idempotencyKey: "00000000-0000-4000-8000-000000000005", expectedSubtotalToman: "120000" };
const empty: CheckoutSnapshot = { cart: { version: 4, canCheckout: false, items: [], subtotalToman: "0" }, book: { version: 2, addresses: [] } };
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(readPendingReservation).mockReset().mockResolvedValue(null);
  vi.mocked(readCheckout).mockReset().mockResolvedValue(empty);
});
describe("native checkout entry", () => {
  it("prioritizes the persisted command over a new checkout, even without cart data", async () => {
    vi.mocked(readPendingReservation).mockResolvedValue(command);
    expect(await loadCheckoutEntry("token", false)).toEqual({ kind: "pending", command });
    expect(await loadCheckoutEntry("token", true)).toEqual({ kind: "pending", command });
    expect(readCheckout).not.toHaveBeenCalled();
    expect(prepareReservation).not.toHaveBeenCalled();
    expect(recoverReservation).not.toHaveBeenCalled();
    expect(dispatchReservation).not.toHaveBeenCalled();
  });
  it("has a recovery-only empty state without reading or mutating the cart", async () => {
    expect(await loadCheckoutEntry("token", true)).toEqual({ kind: "no-pending" });
    expect(readCheckout).not.toHaveBeenCalled();
    expect(dispatchReservation).not.toHaveBeenCalled();
  });
  it("loads the current cart only after confirming there is no pending command", async () => {
    const signal = new AbortController().signal;
    expect(await loadCheckoutEntry("token", false, signal)).toEqual({ kind: "review", snapshot: empty });
    expect(readPendingReservation).toHaveBeenCalledWith("token");
    expect(readCheckout).toHaveBeenCalledWith("token", signal);
    expect(vi.mocked(readPendingReservation).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(readCheckout).mock.invocationCallOrder[0]!);
    expect(dispatchReservation).not.toHaveBeenCalled();
  });
  it("fails closed when the durable journal is unreadable", async () => {
    vi.mocked(readPendingReservation).mockRejectedValue(new Error("storage unavailable"));
    await expect(loadCheckoutEntry("token", false)).rejects.toThrow("storage unavailable");
    expect(readCheckout).not.toHaveBeenCalled();
    expect(prepareReservation).not.toHaveBeenCalled();
  });
  it("does not start a cart read after navigation aborts the journal read", async () => {
    const controller = new AbortController();
    vi.mocked(readPendingReservation).mockImplementationOnce(async () => { controller.abort(); return null; });
    await expect(loadCheckoutEntry("token", false, controller.signal)).rejects.toThrow();
    expect(readCheckout).not.toHaveBeenCalled();
    expect(dispatchReservation).not.toHaveBeenCalled();
  });
});
