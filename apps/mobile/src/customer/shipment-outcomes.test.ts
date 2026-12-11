import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../api/client", () => ({ apiJson: vi.fn() }));
import { apiJson } from "../api/client";
import { parseCustomerOrder, parseCustomerShipment } from "./orders";
import { canConfirmReceipt, canReportIssue, eligibleShipment, issueOptions, normalizeIssue, submitShipmentOutcome } from "./shipment-outcomes";
const orderId = "00000000-0000-4000-8000-000000000001";
const productId = "00000000-0000-4000-8000-000000000002";
const shipmentId = "00000000-0000-4000-8000-000000000003";
const time = "2026-10-04T10:00:00.000Z";
const shipment = { id: shipmentId, status: "reported_dispatched", source: "artist_report", carrierVerified: false, carrierName: "حمل", trackingCode: "001", reportedAt: time, customerVersion: 2, receipt: null, issue: null };
const receipt = { source: "customer_confirmation", receivedAt: time };
const issue = { kind: "damaged", description: "آسیب", status: "open", resolution: null, resolutionSummary: null, refundReview: null };
const received = { ...shipment, customerVersion: 3, receipt };
const reported = { ...shipment, customerVersion: 3, issue };
const order = (value: unknown) => ({ id: orderId, status: "placed", paymentStatus: "paid", version: 5, createdAt: time, reservedUntil: "2026-10-04T10:30:00.000Z", subtotalToman: "120000", shippingAddress: { recipientName: "گیرنده", recipientPhone: "+989121234567", province: "تهران", city: "تهران", postalCode: "0123456789", fullAddress: "نشانی آزمون" }, items: [{ productId, title: "اثر", quantity: 2, unitPriceToman: "60000", lineSubtotalToman: "120000", imageIds: [] }], preparation: [{ items: [productId], status: "ready_for_dispatch", version: 7, shipment: value }] });
const previous = parseCustomerOrder(order(shipment))!;
const path = "/api/v1/customer/orders/" + orderId;
const writes = () => vi.mocked(apiJson).mock.calls.filter(([p]) => p.endsWith("/receipt") || p.endsWith("/issues"));
beforeEach(() => vi.mocked(apiJson).mockReset());
describe("native shipment outcomes", () => {
  it("uses only owned paid placed shipment and separate customer revision", async () => {
    expect(eligibleShipment(previous, shipmentId)?.customerVersion).toBe(2);
    expect(eligibleShipment({ ...previous, paymentStatus: "unpaid" }, shipmentId)).toBeNull();
    expect(eligibleShipment(previous, productId)).toBeNull();
    await expect(submitShipmentOutcome("token", { ...previous, paymentStatus: "unpaid" }, shipmentId, { kind: "receipt" })).rejects.toThrow();
    expect(apiJson).not.toHaveBeenCalled();
  });
  it("implements receipt and issue eligibility including closed customer follow-up", () => {
    const open = parseCustomerShipment(reported)!;
    expect(canConfirmReceipt(open)).toBe(false); expect(canReportIssue(open)).toBe(false);
    expect(canConfirmReceipt(parseCustomerShipment({ ...reported, issue: { ...issue, status: "closed", resolution: "customer_follow_up_complete" } })!)).toBe(true);
    expect(canConfirmReceipt(parseCustomerShipment({ ...reported, issue: { ...issue, status: "closed", resolution: "referred_for_refund_review" } })!)).toBe(false);
    const got = parseCustomerShipment(received)!;
    expect(canConfirmReceipt(got)).toBe(false); expect(canReportIssue(got)).toBe(true); expect(issueOptions(got)).not.toContain("not_received");
    expect(canReportIssue(parseCustomerShipment({ ...shipment, customerVersion: 2147483647 })!)).toBe(false);
  });
  it("validates normalized description against existing server limits", () => {
    expect(normalizeIssue("  آسیب  ")).toBe("آسیب");
    for (const bad of ["", "   ", "a\nb", "\u202eabc", "x".repeat(2001)]) expect(() => normalizeIssue(bad)).toThrow();
  });
  it("confirms receipt only after exact pre-read, POST and independent order readback", async () => {
    vi.mocked(apiJson).mockResolvedValueOnce(order(shipment)).mockResolvedValueOnce(received).mockResolvedValueOnce(order(received));
    const result = await submitShipmentOutcome("token", previous, shipmentId, { kind: "receipt" });
    expect(eligibleShipment(result, shipmentId)?.receivedAt).toBe(time);
    expect(apiJson).toHaveBeenNthCalledWith(1, path, "token", { signal: undefined });
    expect(apiJson).toHaveBeenNthCalledWith(2, path + "/shipments/" + shipmentId + "/receipt", "token", { method: "POST", body: JSON.stringify({ version: 2 }) });
    expect(apiJson).toHaveBeenNthCalledWith(3, path, "token", { signal: undefined });
  });
  it("reports the exact kind and trimmed description without inventing a refund", async () => {
    vi.mocked(apiJson).mockResolvedValueOnce(order(shipment)).mockResolvedValueOnce(reported).mockResolvedValueOnce(order(reported));
    const result = await submitShipmentOutcome("token", previous, shipmentId, { kind: "issue", issueKind: "damaged", description: "  آسیب " });
    expect(eligibleShipment(result, shipmentId)?.issue).toMatchObject({ kind: "damaged", description: "آسیب", refundReview: null });
    expect(apiJson).toHaveBeenNthCalledWith(2, path + "/shipments/" + shipmentId + "/issues", "token", { method: "POST", body: JSON.stringify({ version: 2, kind: "damaged", description: "آسیب" }) });
  });
  it("rejects contradictory nonreceipt after receipt and stale snapshots before POST", async () => {
    await expect(submitShipmentOutcome("token", parseCustomerOrder(order(received))!, shipmentId, { kind: "issue", issueKind: "not_received", description: "نرسیده" })).rejects.toThrow();
    vi.mocked(apiJson).mockResolvedValueOnce(order(received));
    await expect(submitShipmentOutcome("token", previous, shipmentId, { kind: "receipt" })).rejects.toThrow();
    expect(writes()).toHaveLength(0);
  });
  it("rejects wrong shipment, carrier source, and nonadvancing acknowledgements", async () => {
    for (const bad of [{ ...received, id: productId }, { ...received, carrierVerified: true }, { ...received, customerVersion: 2 }]) {
      vi.mocked(apiJson).mockResolvedValueOnce(order(shipment)).mockResolvedValueOnce(bad);
      await expect(submitShipmentOutcome("token", previous, shipmentId, { kind: "receipt" })).rejects.toThrow();
    }
    expect(writes()).toHaveLength(3);
  });
  it("rejects lost or contradictory readback without automatic replay", async () => {
    vi.mocked(apiJson).mockResolvedValueOnce(order(shipment)).mockResolvedValueOnce(received).mockResolvedValueOnce(order(shipment));
    await expect(submitShipmentOutcome("token", previous, shipmentId, { kind: "receipt" })).rejects.toThrow();
    vi.mocked(apiJson).mockResolvedValueOnce(order(shipment)).mockRejectedValueOnce(new Error("network lost"));
    await expect(submitShipmentOutcome("token", previous, shipmentId, { kind: "receipt" })).rejects.toThrow("network lost");
    expect(writes()).toHaveLength(2);
  });
  it("blocks simultaneous local commands and stops before dispatch on navigation abort", async () => {
    const controller = new AbortController();
    vi.mocked(apiJson).mockImplementationOnce(async () => { controller.abort(); return order(shipment); });
    const first = submitShipmentOutcome("token", previous, shipmentId, { kind: "receipt" }, controller.signal);
    await expect(submitShipmentOutcome("token", previous, shipmentId, { kind: "receipt" })).rejects.toThrow();
    await expect(first).rejects.toThrow();
    expect(writes()).toHaveLength(0);
  });
});
