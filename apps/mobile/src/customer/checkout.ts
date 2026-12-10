import { readCart, type CustomerCart } from "./cart";
import { readAddresses, type AddressBook, type CustomerAddress } from "./addresses";
import { isUuid } from "./commerce-types";

export type CheckoutSnapshot = { cart: CustomerCart; book: AddressBook };
export type CheckoutReview = { cartVersion: number; addressBookVersion: number; address: CustomerAddress; subtotalToman: string; items: CustomerCart["items"] };

export async function readCheckout(token: string, signal?: AbortSignal): Promise<CheckoutSnapshot> {
  const [cart, book] = await Promise.all([readCart(token, signal), readAddresses(token, signal)]);
  return { cart, book };
}
export function cartReady(cart: CustomerCart): boolean {
  return cart.canCheckout && cart.items.length > 0 && cart.subtotalToman !== null && /^[1-9]\d{0,22}$/.test(cart.subtotalToman) && cart.items.every(item => item.status === "available" && item.product !== null);
}
export function selectReview(snapshot: CheckoutSnapshot, addressId: string): CheckoutReview {
  if (!cartReady(snapshot.cart) || snapshot.book.version >= 2147483647) throw new Error("سبد خرید یا آدرس برای ادامه آماده نیست.");
  const address = isUuid(addressId) ? snapshot.book.addresses.find(a => a.id === addressId) : undefined;
  if (!address) throw new Error("آدرس ارسال را دوباره انتخاب کنید.");
  return { cartVersion: snapshot.cart.version, addressBookVersion: snapshot.book.version, address: { ...address }, subtotalToman: snapshot.cart.subtotalToman!, items: snapshot.cart.items.map(item => ({ ...item, product: item.product ? { ...item.product } : null })) };
}
export function sameReview(before: CheckoutReview, after: CheckoutReview): boolean {
  // Both objects are canonical projections from the validated API parsers.
  return JSON.stringify(before) === JSON.stringify(after);
}
export async function refreshReview(token: string, previous: CheckoutReview, signal?: AbortSignal): Promise<CheckoutReview> {
  const fresh = selectReview(await readCheckout(token, signal), previous.address.id);
  if (!sameReview(previous, fresh)) throw new Error("قیمت، موجودی، سبد یا آدرس تغییر کرده است. دوباره انتخاب کنید.");
  return fresh;
}
