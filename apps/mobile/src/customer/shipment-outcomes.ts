import { apiJson } from "../api/client";
import { isUuid } from "./commerce-types";
import { parseCustomerShipment, readOrder, shipmentIssueLabels, type CustomerOrder, type CustomerShipment, type ShipmentIssue } from "./orders";

export type OutcomeIntent = { kind: "receipt" } | { kind: "issue"; issueKind: ShipmentIssue["kind"]; description: string };
const inFlight = new Set<string>();
export function eligibleShipment(order: CustomerOrder, shipmentId: string): CustomerShipment | null {
  if (!isUuid(order.id) || !isUuid(shipmentId) || order.status !== "placed" || order.paymentStatus !== "paid") return null;
  const group = order.preparation.find(g => g.status === "ready_for_dispatch" && g.shipment?.id === shipmentId);
  return group?.shipment ?? null;
}
function writable(shipment: CustomerShipment): boolean {
  return Number.isInteger(shipment.customerVersion) && shipment.customerVersion >= 0 && shipment.customerVersion < 2147483647;
}
export function canConfirmReceipt(shipment: CustomerShipment): boolean {
  return writable(shipment) && !shipment.receivedAt && (!shipment.issue ||
    (shipment.issue.status === "closed" && shipment.issue.resolution === "customer_follow_up_complete"));
}
export function canReportIssue(shipment: CustomerShipment): boolean {
  return writable(shipment) && !shipment.issue;
}
export function issueOptions(shipment: CustomerShipment): ShipmentIssue["kind"][] {
  return (Object.keys(shipmentIssueLabels) as ShipmentIssue["kind"][]).filter(kind => !shipment.receivedAt || kind !== "not_received");
}
export function normalizeIssue(description: string): string {
  if (/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(description)) throw new Error("شرح مشکل نویسه نامعتبر دارد.");
  const value = description.trim();
  if (!value || value.length > 2000) throw new Error("شرح مشکل باید بین ۱ تا ۲۰۰۰ نویسه باشد.");
  return value;
}
function sameDispatch(a: CustomerShipment, b: CustomerShipment): boolean {
  return a.id === b.id && a.carrierName === b.carrierName && a.trackingCode === b.trackingCode && a.reportedAt === b.reportedAt;
}
function sameIssueIdentity(a: CustomerShipment, b: CustomerShipment): boolean {
  return a.issue === null ? b.issue === null : b.issue?.kind === a.issue.kind && b.issue.description === a.issue.description;
}
function preserves(a: CustomerShipment, b: CustomerShipment): boolean {
  return sameDispatch(a, b) && (!a.receivedAt || b.receivedAt === a.receivedAt) &&
    (!a.issue || sameIssueIdentity(a, b));
}
// Only an explicit user action can call this adapter. Server customerVersion,
// not the order or artist preparation revision, binds the mutation.
export async function submitShipmentOutcome(token: string, previous: CustomerOrder, shipmentId: string, intent: OutcomeIntent, signal?: AbortSignal): Promise<CustomerOrder> {
  const prior = eligibleShipment(previous, shipmentId);
  if (!prior || signal?.aborted || inFlight.has(previous.id)) throw new Error("مرسوله برای این عملیات معتبر نیست.");
  const version = prior.customerVersion;
  let command: { version: number } | { version: number; kind: ShipmentIssue["kind"]; description: string };
  if (intent.kind === "receipt") {
    if (!canConfirmReceipt(prior)) throw new Error("تأیید دریافت مجاز نیست.");
    command = { version };
  } else {
    if (!canReportIssue(prior) || !issueOptions(prior).includes(intent.issueKind)) throw new Error("ثبت این مشکل مجاز نیست.");
    command = { version, kind: intent.issueKind, description: normalizeIssue(intent.description) };
  }
  inFlight.add(previous.id);
  try {
    const current = await readOrder(token, previous.id, signal);
    const shipment = eligibleShipment(current, shipmentId);
    if (!shipment || JSON.stringify(prior) !== JSON.stringify(shipment) || signal?.aborted) throw new Error("وضعیت مرسوله تغییر کرده است؛ دوباره بررسی کنید.");
    const path = "/api/v1/customer/orders/" + current.id + "/shipments/" + shipmentId + (intent.kind === "receipt" ? "/receipt" : "/issues");
    const ack = parseCustomerShipment(await apiJson(path, token, { method: "POST", body: JSON.stringify(command) }));
    if (!ack || !preserves(prior, ack) || ack.customerVersion !== version + 1 ||
        (intent.kind === "receipt" ? !ack.receivedAt || !sameIssueIdentity(prior, ack) :
          !("kind" in command) || ack.issue?.kind !== command.kind || ack.issue.description !== command.description || ack.receivedAt !== prior.receivedAt)) {
      throw new Error("نتیجه ثبت تأیید نشد؛ وضعیت سفارش را تازه‌سازی کنید.");
    }
    const fresh = await readOrder(token, current.id, signal);
    const verified = eligibleShipment(fresh, shipmentId);
    if (!verified || !preserves(ack, verified) || verified.customerVersion < ack.customerVersion ||
        (intent.kind === "receipt" && verified.receivedAt !== ack.receivedAt)) {
      throw new Error("نتیجه ثبت تأیید نشد؛ وضعیت سفارش را تازه‌سازی کنید.");
    }
    return fresh;
  } finally { inFlight.delete(previous.id); }
}
