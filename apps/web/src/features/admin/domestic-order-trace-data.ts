export const traceOrderStatuses = ["reserved", "cancelled", "expired", "placed"] as const;
export const tracePaymentStatuses = ["unpaid", "paid", "reconciliation_required"] as const;
const orderIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const isTraceOrderId = (id: string) => orderIdPattern.test(id);
export type DomesticOrderTraceSummary = Readonly<{
 orderId: string;
 status: (typeof traceOrderStatuses)[number];
 paymentStatus: (typeof tracePaymentStatuses)[number];
 artistGroups: number;
 dispatchReports: number;
 customerReceipts: number;
 unresolvedIssues: number;
}>;

function row(value: unknown): Record<string, unknown> | null {
 return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}
function member<T extends string>(values: readonly T[], value: unknown): value is T {
 return typeof value === "string" && values.some(item => item === value);
}
export function summarizeDomesticOrderTrace(value: unknown, orderId: string): DomesticOrderTraceSummary | null {
 const trace = row(value), order = row(trace?.order);
 if (!isTraceOrderId(orderId) || !order || order.id !== orderId.toLowerCase() ||
   !member(traceOrderStatuses, order.status) || !member(tracePaymentStatuses, order.paymentStatus) ||
   !Array.isArray(trace?.fulfillment)) return null;
 let dispatchReports = 0, customerReceipts = 0, unresolvedIssues = 0;
 for (const raw of trace.fulfillment) {
  const group = row(raw);
  if (!group) return null;
  if (group.shipment === null) continue;
  const shipment = row(group.shipment);
  if (!shipment || (shipment.receipt !== null && !row(shipment.receipt))) return null;
  dispatchReports++;
  if (shipment.receipt !== null) customerReceipts++;
  if (shipment.issue !== null) {
   const issue = row(shipment.issue);
   if (!issue || !member(["open", "in_review", "closed"], issue.status)) return null;
   if (issue.status !== "closed") unresolvedIssues++;
  }
 }
 return { orderId: orderId.toLowerCase(), status: order.status, paymentStatus: order.paymentStatus,
  artistGroups: trace.fulfillment.length, dispatchReports, customerReceipts, unresolvedIssues };
}
export function parseDomesticOrderTraceSummary(value: unknown, id: string): DomesticOrderTraceSummary | null {
 const s = row(value);
 if (!s || s.orderId !== id.toLowerCase() || !isTraceOrderId(id) ||
  !member(traceOrderStatuses, s.status) || !member(tracePaymentStatuses, s.paymentStatus)) return null;
 const n = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
 if (!n(s.artistGroups) || !n(s.dispatchReports) || !n(s.customerReceipts) || !n(s.unresolvedIssues) ||
  s.dispatchReports > s.artistGroups || s.customerReceipts > s.dispatchReports || s.unresolvedIssues > s.dispatchReports) return null;
 return { orderId: id.toLowerCase(), status: s.status, paymentStatus: s.paymentStatus, artistGroups: s.artistGroups,
  dispatchReports: s.dispatchReports, customerReceipts: s.customerReceipts, unresolvedIssues: s.unresolvedIssues };
}
