import { readCheckout, type CheckoutSnapshot } from "./checkout";
import { readPendingReservation, type ReservationCommand } from "./reservation-journal";

export type CheckoutEntry = { kind: "pending"; command: ReservationCommand } | { kind: "review"; snapshot: CheckoutSnapshot } | { kind: "no-pending" };

// On every entry, including relaunch and an empty cart, inspect durable state first.
// This is read-only: never prepare, dispatch or replay a reservation during mounting.
export async function loadCheckoutEntry(token: string, recoveryOnly: boolean, signal?: AbortSignal): Promise<CheckoutEntry> {
  const pending = await readPendingReservation(token);
  if (signal?.aborted) throw new Error("درخواست بررسی متوقف شد.");
  if (pending) return { kind: "pending", command: pending };
  if (recoveryOnly) return { kind: "no-pending" };
  const snapshot = await readCheckout(token, signal);
  if (signal?.aborted) throw new Error("درخواست بررسی متوقف شد.");
  return { kind: "review", snapshot };
}
