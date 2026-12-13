import { beforeEach, describe, expect, it, vi } from "vitest";
const storage = vi.hoisted(() => new Map<string, string>());
vi.mock("expo-secure-store", () => ({
  getItemAsync: vi.fn(async (key: string) => storage.get(key) ?? null),
  setItemAsync: vi.fn(async (key: string, value: string) => { storage.set(key, value); }),
  deleteItemAsync: vi.fn(async (key: string) => { storage.delete(key); })
}));
vi.mock("../api/client", () => ({ apiJson: vi.fn(), getApiBaseUrl: vi.fn(() => "https://api.example.test") }));
vi.mock("./checkout", () => ({ refreshReview: vi.fn() }));
import { apiJson, getApiBaseUrl } from "../api/client";
import { refreshReview, type CheckoutReview } from "./checkout";
import { dispatchReservation, prepareReservation, readPendingReservation, recoverReservation, parseReservationCommand } from "./reservation-journal";
const userA = "00000000-0000-4000-8000-000000000001";
const userB = "00000000-0000-4000-8000-000000000002";
const addressId = "00000000-0000-4000-8000-000000000003";
const productId = "00000000-0000-4000-8000-000000000004";
const key = "00000000-0000-4000-8000-000000000005";
const orderId = "00000000-0000-4000-8000-000000000006";
const shippingAddress = { recipientName: "گیرنده", recipientPhone: "+989121234567", province: "تهران", city: "تهران", postalCode: "0123456789", fullAddress: "نشانی آزمون" };
const review: CheckoutReview = { cartVersion: 3, addressBookVersion: 2, address: { ...shippingAddress, id: addressId, isDefault: true }, subtotalToman: "9007199254740993", items: [{ productId, quantity: 1, status: "available", product: { id: productId, title: "اثر", priceToman: "9007199254740993", coverImageId: null }, lineSubtotalToman: "9007199254740993" }] };
const command = { cartVersion: 3, addressBookVersion: 2, addressId, idempotencyKey: key, expectedSubtotalToman: "9007199254740993" };
const order = { id: orderId, status: "reserved", paymentStatus: "unpaid", version: 0, createdAt: "2026-10-04T10:00:00.000Z", reservedUntil: "2026-10-04T10:30:00.000Z", subtotalToman: command.expectedSubtotalToman, shippingAddress, preparation: [], items: [{ productId, title: "اثر", quantity: 1, unitPriceToman: command.expectedSubtotalToman, lineSubtotalToman: command.expectedSubtotalToman, imageIds: [] }] };
let recovery: unknown;
let submission: unknown;
let detail: unknown;
let networkFailure: boolean;
let afterSubmissionRecovery: unknown;
let recoveryFailure: boolean;
beforeEach(() => {
  storage.clear(); recovery = { status: "unresolved" }; submission = order; detail = order; networkFailure = false; afterSubmissionRecovery = { status: "found", order }; recoveryFailure = false;
  vi.mocked(getApiBaseUrl).mockReturnValue("https://api.example.test");
  vi.mocked(refreshReview).mockReset().mockResolvedValue(review);
  vi.mocked(apiJson).mockReset().mockImplementation(async (path, token) => {
    if (path === "/api/v1/identity/context") return { userId: token === "b" ? userB : userA, activeRole: token === "artist" ? "artist" : "customer" };
    if (path.endsWith("/checkout-key")) return { idempotencyKey: key };
    if (path.endsWith("/checkout-recovery")) { if (recoveryFailure) throw new Error("recovery unavailable"); return recovery; }
    if (path === "/api/v1/customer/orders/" + orderId) return detail;
    if (path === "/api/v1/customer/orders") { if (networkFailure) throw new Error("network lost"); recovery = afterSubmissionRecovery; return submission; }
    throw new Error("unexpected request");
  });
});
function writes() { return vi.mocked(apiJson).mock.calls.filter(([path]) => path === "/api/v1/customer/orders"); }
describe("durable native checkout journal", () => {
  it("persists an exact compact command before any mutation, with no address details or token", async () => {
    expect(await prepareReservation("a", review)).toEqual(command);
    expect(await readPendingReservation("a")).toEqual(command);
    expect([...storage.values()]).toEqual([JSON.stringify(command)]);
    expect(writes()).toHaveLength(0);
    await expect(prepareReservation("a", review)).rejects.toThrow();
    expect(writes()).toHaveLength(0);
  });
  it("isolates pending state by authenticated account, role and API origin", async () => {
    await prepareReservation("a", review);
    expect(await readPendingReservation("b")).toBeNull();
    await expect(dispatchReservation("b", key)).rejects.toThrow();
    await expect(readPendingReservation("artist")).rejects.toThrow();
    vi.mocked(getApiBaseUrl).mockReturnValue("https://other.example.test");
    expect(await readPendingReservation("a")).toBeNull();
    vi.mocked(getApiBaseUrl).mockReturnValue("https://api.example.test");
    expect(await readPendingReservation("a")).toEqual(command);
    expect(writes()).toHaveLength(0);
  });
  it("preserves the key after uncertain network failure and only explicitly replays the same command", async () => {
    await prepareReservation("a", review); networkFailure = true;
    await expect(dispatchReservation("a", key)).rejects.toThrow("network lost");
    expect(await readPendingReservation("a")).toEqual(command);
    expect(await recoverReservation("a", key)).toEqual({ status: "unresolved" });
    expect(writes()).toHaveLength(1);
    networkFailure = false;
    expect(await dispatchReservation("a", key)).toMatchObject({ status: "found", order: { id: orderId } });
    expect(writes()).toEqual([0, 1].map(() => ["/api/v1/customer/orders", "a", { method: "POST", body: JSON.stringify(command) }]));
    expect(await readPendingReservation("a")).toBeNull();
  });
  it("recovers a committed order without another order POST and reads authoritative detail", async () => {
    await prepareReservation("a", review);
    recovery = { status: "found", order };
    detail = { ...order, version: 1, status: "expired" };
    expect(await recoverReservation("a", key)).toMatchObject({ status: "found", order: { status: "expired", version: 1 } });
    expect(writes()).toHaveLength(0);
    expect(await readPendingReservation("a")).toBeNull();
  });
  it("clears only conclusively obsolete attempts, never unresolved or malformed results", async () => {
    await prepareReservation("a", review);
    expect(await recoverReservation("a", key)).toEqual({ status: "unresolved" });
    recovery = { status: "unknown" };
    await expect(recoverReservation("a", key)).rejects.toThrow();
    expect(await readPendingReservation("a")).toEqual(command);
    recovery = { status: "obsolete" };
    expect(await recoverReservation("a", key)).toEqual({ status: "obsolete" });
    expect(await readPendingReservation("a")).toBeNull();
    expect(writes()).toHaveLength(0);
  });
  it("rejects malformed or contradictory receipts and stale expected keys without clearing", async () => {
    await prepareReservation("a", review);
    await expect(dispatchReservation("a", orderId)).rejects.toThrow();
    expect(writes()).toHaveLength(0);
    submission = { ...order, subtotalToman: "1" };
    await expect(dispatchReservation("a", key)).rejects.toThrow();
    recovery = { status: "found", order }; detail = { ...order, shippingAddress: { ...shippingAddress, city: "قم" } };
    await expect(recoverReservation("a", key)).rejects.toThrow();
    expect(await readPendingReservation("a")).toEqual(command);
  });
  it("does not clear for a different valid order with the same subtotal in the POST acknowledgement", async () => {
    await prepareReservation("a", review);
    submission = { ...order, id: "00000000-0000-4000-8000-000000000007" };
    await expect(dispatchReservation("a", key)).rejects.toThrow();
    expect(await readPendingReservation("a")).toEqual(command);
    expect(writes()).toHaveLength(1);
    expect(await recoverReservation("a", key)).toMatchObject({ status: "found", order: { id: orderId } });
    expect(writes()).toHaveLength(1);
  });
  it("retains the journal after successful POST but unresolved, obsolete, malformed or unavailable key recovery", async () => {
    await prepareReservation("a", review);
    for (const response of [{ status: "unresolved" }, { status: "obsolete" }, { status: "unknown" }]) {
      recovery = { status: "unresolved" }; afterSubmissionRecovery = response;
      await expect(dispatchReservation("a", key)).rejects.toThrow();
      expect(await readPendingReservation("a")).toEqual(command);
    }
    recovery = { status: "unresolved" };
    vi.mocked(apiJson).mockImplementationOnce(async () => ({ userId: userA, activeRole: "customer" }))
      .mockImplementationOnce(async () => ({ status: "unresolved" }))
      .mockImplementationOnce(async () => { recoveryFailure = true; return order; });
    await expect(dispatchReservation("a", key)).rejects.toThrow("recovery unavailable");
    expect(await readPendingReservation("a")).toEqual(command);
    recoveryFailure = false; recovery = { status: "found", order };
    expect(await recoverReservation("a", key)).toMatchObject({ status: "found", order: { id: orderId } });
    expect(await readPendingReservation("a")).toBeNull();
  });
  it("fails closed on corrupted journals and serializes concurrent preparations", async () => {
    const results = await Promise.allSettled([prepareReservation("a", review), prepareReservation("a", review)]);
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    const storedKey = [...storage.keys()][0]!;
    storage.set(storedKey, "{bad");
    await expect(readPendingReservation("a")).rejects.toThrow();
    await expect(prepareReservation("a", review)).rejects.toThrow();
    expect(storage.get(storedKey)).toBe("{bad");
    expect(parseReservationCommand({ ...command, expectedSubtotalToman: 10 })).toBeNull();
    expect(writes()).toHaveLength(0);
  });
});
