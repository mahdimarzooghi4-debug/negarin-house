import * as SecureStore from "expo-secure-store";
import { apiJson, getApiBaseUrl } from "../api/client";
import { parseIdentityContext } from "../auth/identity";
import { isUuid } from "./commerce-types";
import { refreshReview, type CheckoutReview } from "./checkout";
import { parseCustomerOrder, readOrder, type CustomerOrder } from "./orders";

export type ReservationCommand = { cartVersion: number; addressBookVersion: number; addressId: string; idempotencyKey: string; expectedSubtotalToman: string };
export type RecoveryResult = { status: "unresolved" } | { status: "obsolete" } | { status: "found"; order: CustomerOrder };
const locks = new Set<string>();
const root = "/api/v1/customer/orders";
function record(value: unknown): Record<string, unknown> | null { return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null; }
function version(value: unknown): value is number { return typeof value === "number" && Number.isInteger(value) && value >= 0 && value < 2147483647; }
function keyUuid(value: unknown): value is string { return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value); }
export function parseReservationCommand(value: unknown): ReservationCommand | null {
  const v = record(value);
  if (!v || Object.keys(v).length !== 5 || !version(v.cartVersion) || !version(v.addressBookVersion) || !isUuid(v.addressId) ||
      !keyUuid(v.idempotencyKey) || typeof v.expectedSubtotalToman !== "string" || !/^[1-9]\d{0,22}$/.test(v.expectedSubtotalToman)) return null;
  return { cartVersion: v.cartVersion, addressBookVersion: v.addressBookVersion, addressId: v.addressId.toLowerCase(), idempotencyKey: v.idempotencyKey, expectedSubtotalToman: v.expectedSubtotalToman };
}
async function accountKey(token: string): Promise<string> {
  const origin = getApiBaseUrl();
  if (!origin) throw new Error("آدرس امن API برای بازیابی سفارش معتبر نیست.");
  const context = parseIdentityContext(await apiJson("/api/v1/identity/context", token));
  if (context.activeRole !== "customer") throw new Error("نقش مشتری فعال نیست.");
  // SecureStore keys accept only alphanumeric, period, hyphen and underscore.
  // Encode the whole origin to prevent collisions between environments.
  const scope = Array.from(origin).map(c => c.charCodeAt(0).toString(16).padStart(4, "0")).join("");
  return "negarin.checkout.v1." + scope + "." + context.userId.toLowerCase();
}
async function locked<T>(token: string, run: (key: string) => Promise<T>): Promise<T> {
  const key = await accountKey(token);
  if (locks.has(key)) throw new Error("درخواست دیگری در حال بررسی است.");
  locks.add(key);
  try { return await run(key); } finally { locks.delete(key); }
}
async function load(key: string): Promise<ReservationCommand | null> {
  const raw = await SecureStore.getItemAsync(key);
  if (raw === null) return null;
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error("اطلاعات بازیابی سفارش معتبر نیست."); }
  const command = parseReservationCommand(value);
  if (!command) throw new Error("اطلاعات بازیابی سفارش معتبر نیست.");
  return command;
}
async function exactPending(key: string, expectedKey: string): Promise<ReservationCommand> {
  const command = await load(key);
  if (!command || command.idempotencyKey !== expectedKey) throw new Error("درخواست بازیابی تغییر کرده است؛ دوباره بررسی کنید.");
  return command;
}
export async function readPendingReservation(token: string): Promise<ReservationCommand | null> {
  return locked(token, load);
}
// Called only following an explicit user confirmation. Persists the immutable command
// before any order mutation is possible. Preparing never reserves stock.
export async function prepareReservation(token: string, review: CheckoutReview): Promise<ReservationCommand> {
  return locked(token, async key => {
    if (await load(key)) throw new Error("ابتدا نتیجه درخواست قبلی را بررسی کنید.");
    const fresh = await refreshReview(token, review);
    const issued = record(await apiJson(root + "/checkout-key", token));
    const command = parseReservationCommand({ cartVersion: fresh.cartVersion, addressBookVersion: fresh.addressBookVersion, addressId: fresh.address.id, idempotencyKey: issued?.idempotencyKey, expectedSubtotalToman: fresh.subtotalToman });
    if (!command) throw new Error("شناسه ثبت سفارش معتبر نیست.");
    await SecureStore.setItemAsync(key, JSON.stringify(command));
    const persisted = await load(key);
    if (!persisted || JSON.stringify(persisted) !== JSON.stringify(command)) throw new Error("ذخیره درخواست ثبت سفارش تأیید نشد.");
    return command;
  });
}
function immutableOrder(order: CustomerOrder) {
  return { id: order.id, createdAt: order.createdAt, reservedUntil: order.reservedUntil, subtotalToman: order.subtotalToman, shippingAddress: order.shippingAddress, items: order.items };
}
async function reconcile(token: string, key: string, command: ReservationCommand, payload: unknown): Promise<RecoveryResult> {
  const order = parseCustomerOrder(payload);
  if (!order || order.subtotalToman !== command.expectedSubtotalToman) throw new Error("پاسخ سفارش معتبر نیست؛ درخواست محفوظ است.");
  const fresh = await readOrder(token, order.id);
  if (fresh.version < order.version || JSON.stringify(immutableOrder(fresh)) !== JSON.stringify(immutableOrder(order))) throw new Error("نتیجه سفارش تأیید نشد؛ درخواست محفوظ است.");
  await SecureStore.deleteItemAsync(key);
  return { status: "found", order: fresh };
}
async function recover(token: string, key: string, command: ReservationCommand, acknowledgement?: CustomerOrder): Promise<RecoveryResult> {
  const result = record(await apiJson(root + "/checkout-recovery", token, { method: "POST", body: JSON.stringify(command) }));
  if (result?.status === "found") {
    const order = parseCustomerOrder(result.order);
    if (!order || (acknowledgement && (order.version < acknowledgement.version ||
        JSON.stringify(immutableOrder(order)) !== JSON.stringify(immutableOrder(acknowledgement))))) {
      throw new Error("شناسه یا اطلاعات سفارش با درخواست ثبت‌شده تطابق ندارد؛ درخواست محفوظ است.");
    }
    return reconcile(token, key, command, order);
  }
  if (acknowledgement) throw new Error("ارتباط سفارش با درخواست ثبت‌شده تأیید نشد؛ درخواست محفوظ است.");
  if (result?.status === "obsolete") { await SecureStore.deleteItemAsync(key); return { status: "obsolete" }; }
  if (result?.status === "unresolved") return { status: "unresolved" };
  throw new Error("پاسخ بازیابی معتبر نیست؛ درخواست محفوظ است.");
}
// Explicit check, never dispatches an order. Unknown or failed replies retain the journal.
export async function recoverReservation(token: string, expectedKey: string): Promise<RecoveryResult> {
  return locked(token, async key => recover(token, key, await exactPending(key, expectedKey)));
}
// Only an explicit user action can dispatch/replay. First reconcile, then send the identical
// persisted payload when unresolved. No new key, changed command or automatic retry.
export async function dispatchReservation(token: string, expectedKey: string): Promise<RecoveryResult> {
  return locked(token, async key => {
    const command = await exactPending(key, expectedKey);
    const result = await recover(token, key, command);
    if (result.status !== "unresolved") return result;
    const acknowledgement = parseCustomerOrder(await apiJson(root, token, { method: "POST", body: JSON.stringify(command) }));
    if (!acknowledgement || acknowledgement.subtotalToman !== command.expectedSubtotalToman) {
      throw new Error("پاسخ سفارش معتبر نیست؛ درخواست محفوظ است.");
    }
    // A detail GET by itself proves ownership, not that this specific key created the order.
    // Bind the acknowledgement to the exact persisted command before reading detail/clearing.
    return recover(token, key, command, acknowledgement);
  });
}
