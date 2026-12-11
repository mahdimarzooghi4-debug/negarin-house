import { apiJson } from "../api/client";
import { isUuid } from "./commerce-types";
import { parseCustomerOrder, readOrder, type CustomerOrder } from "./orders";

const inFlight = new Set<string>();
export function canCancelReservation(order: CustomerOrder): boolean {
  return isUuid(order.id) && order.status === "reserved" && order.paymentStatus === "unpaid" &&
    Number.isInteger(order.version) && order.version >= 0 && order.version < 2147483647;
}
function immutable(order: CustomerOrder) {
  return { id: order.id, createdAt: order.createdAt, reservedUntil: order.reservedUntil, subtotalToman: order.subtotalToman,
    shippingAddress: order.shippingAddress, items: order.items };
}
function sameImmutable(a: CustomerOrder, b: CustomerOrder): boolean {
  return JSON.stringify(immutable(a)) === JSON.stringify(immutable(b));
}
function released(order: CustomerOrder): boolean {
  return order.status === "cancelled" || order.status === "expired";
}
export type CancellationResult = { kind: "already-released" | "confirmed"; order: CustomerOrder };

// Only called after an explicit confirmation. No automatic POST replay.
// Read the exact order again before mutation; never silently upgrade the confirmed revision.
export async function cancelReservation(token: string, previous: CustomerOrder, signal?: AbortSignal): Promise<CancellationResult> {
  if (!canCancelReservation(previous) || signal?.aborted || inFlight.has(previous.id)) throw new Error("لغو این رزرو مجاز نیست یا نیاز به بررسی دوباره دارد.");
  inFlight.add(previous.id);
  try {
    const current = await readOrder(token, previous.id, signal);
    if (!sameImmutable(previous, current) || current.version < previous.version || signal?.aborted) throw new Error("اطلاعات سفارش تغییر کرده است.");
    if (released(current) && current.version > previous.version && current.paymentStatus === "unpaid") return { kind: "already-released", order: current };
    if (!canCancelReservation(current) || current.version !== previous.version) throw new Error("وضعیت سفارش تغییر کرده است؛ دوباره بررسی کنید.");
    const ack = parseCustomerOrder(await apiJson("/api/v1/customer/orders/" + current.id + "/cancel", token, {
      method: "POST", body: JSON.stringify({ version: current.version })
    }));
    if (!ack || !sameImmutable(current, ack) || !released(ack) || ack.version <= current.version || ack.paymentStatus !== "unpaid") throw new Error("نتیجه لغو تأیید نشد؛ وضعیت سفارش را تازه‌سازی کنید.");
    const fresh = await readOrder(token, current.id, signal);
    if (!sameImmutable(ack, fresh) || fresh.version < ack.version || fresh.status !== ack.status || fresh.paymentStatus !== ack.paymentStatus) throw new Error("نتیجه لغو تأیید نشد؛ وضعیت سفارش را تازه‌سازی کنید.");
    return { kind: "confirmed", order: fresh };
  } finally { inFlight.delete(previous.id); }
}
