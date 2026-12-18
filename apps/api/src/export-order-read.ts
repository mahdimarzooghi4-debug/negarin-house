import { canAccessStaffDomain, type AuthorizationContext } from "@negarin/authz";

/** An exact scope resolved by a future server-side grant lookup, never request JSON. */
export type VerifiedExportOrderScope = Readonly<{
  actorUserId: string;
  role: "export-partner" | "staff";
  partnerId: string;
  marketId: string;
  orderId: string;
}>;

export type ExportOrderReadRecord = Readonly<{
  partnerId: string;
  marketId: string;
  orderId: string;
  xord: string;
  operationCode: string;
}>;

export type ExportOrderSummary = Readonly<Pick<ExportOrderReadRecord, "xord" | "operationCode">>;

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const xordCode = /^XORD-[A-Z0-9]+(?:-[A-Z0-9]+)*$/;
const operationCode = /^[a-z][a-z0-9_]{0,47}$/;

/**
 * Unwired BP-06 projection. The existing identity role alone is not order access.
 * The future repository must query current assignment and record by this exact
 * scope before invoking the projection. No storage, endpoint or grant is created.
 */
export function projectExportOrderSummary(
  actor: AuthorizationContext | null,
  scope: VerifiedExportOrderScope | null,
  requestedOrderId: string,
  record: ExportOrderReadRecord | null
): ExportOrderSummary | null {
  if (
    !actor || !scope || !record ||
    !uuid.test(actor.userId) || !uuid.test(requestedOrderId) ||
    !uuid.test(scope.marketId) || !uuid.test(scope.partnerId) ||
    scope.actorUserId !== actor.userId || scope.role !== actor.activeRole ||
    scope.orderId !== requestedOrderId || record.orderId !== requestedOrderId ||
    scope.partnerId !== record.partnerId || scope.marketId !== record.marketId
  ) return null;

  if (actor.activeRole === "export-partner") {
    if (actor.exportPartnerId !== scope.partnerId) return null;
  } else if (!canAccessStaffDomain(actor, "international").allowed) {
    return null;
  }

  if (record.xord.length > 48 || !xordCode.test(record.xord) || !operationCode.test(record.operationCode)) return null;
  return { xord: record.xord, operationCode: record.operationCode };
}
