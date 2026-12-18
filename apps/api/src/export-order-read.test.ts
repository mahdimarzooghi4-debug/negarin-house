import { describe, expect, it } from "vitest";
import type { AuthorizationContext } from "@negarin/authz";
import { projectExportOrderSummary, type VerifiedExportOrderScope } from "./export-order-read.js";

const uid = (n: number) => "10000000-0000-4000-8000-" + String(n).padStart(12, "0");
const partner: AuthorizationContext = { userId: uid(1), activeRole: "export-partner", exportPartnerId: uid(2) };
const staff: AuthorizationContext = { userId: uid(3), activeRole: "staff", staffPermissionDomains: ["international"] };
const orderId = uid(5);
const scope: VerifiedExportOrderScope = { actorUserId: partner.userId, role: "export-partner", partnerId: uid(2), marketId: uid(4), orderId };
const staffScope: VerifiedExportOrderScope = { ...scope, actorUserId: staff.userId, role: "staff" };
const fixture = { orderId, marketId: scope.marketId, partnerId: scope.partnerId, xord: "XORD-TEST-1", operationCode: "artist_fulfillment",
  trackingCode: "synthetic-tracking", carrier: "synthetic-carrier", eta: "synthetic-eta", paymentStatus: "synthetic-payment", bankAccount: "synthetic-bank-field", settlement: "synthetic-settlement" };

describe("unwired export order summary", () => {
  it("uses the same XORD and operation code for the scoped partner and staff, and omits internals", () => {
    const expected = { xord: "XORD-TEST-1", operationCode: "artist_fulfillment" };
    expect(projectExportOrderSummary(partner, scope, orderId, fixture)).toStrictEqual(expected);
    expect(projectExportOrderSummary(staff, staffScope, orderId, fixture)).toStrictEqual(expected);
  });

  it("requires a fresh exact server-side scope rather than accepting a role alone", () => {
    expect(projectExportOrderSummary(partner, null, orderId, fixture)).toBeNull();
    expect(projectExportOrderSummary(staff, null, orderId, fixture)).toBeNull();
    expect(projectExportOrderSummary(null, scope, orderId, fixture)).toBeNull();
    expect(projectExportOrderSummary(partner, scope, orderId, null)).toBeNull();
  });

  it("does not interchange users, partners, markets, order identifiers or roles", () => {
    expect(projectExportOrderSummary({ ...partner, userId: uid(7) }, scope, orderId, fixture)).toBeNull();
    expect(projectExportOrderSummary({ ...partner, exportPartnerId: uid(7) }, scope, orderId, fixture)).toBeNull();
    expect(projectExportOrderSummary(partner, { ...scope, marketId: uid(7) }, orderId, fixture)).toBeNull();
    expect(projectExportOrderSummary(partner, scope, orderId, { ...fixture, partnerId: uid(7) })).toBeNull();
    expect(projectExportOrderSummary(partner, scope, uid(7), fixture)).toBeNull();
    expect(projectExportOrderSummary(partner, staffScope, orderId, fixture)).toBeNull();
    expect(projectExportOrderSummary({ ...staff, staffPermissionDomains: ["orders"] }, staffScope, orderId, fixture)).toBeNull();
  });

  it("does not synthesize a shared order from an invalid public ID or operation code", () => {
    expect(projectExportOrderSummary(partner, scope, orderId, { ...fixture, xord: "ORDER-TEST-1" })).toBeNull();
    expect(projectExportOrderSummary(partner, scope, orderId, { ...fixture, operationCode: "Not recorded" })).toBeNull();
  });
});
