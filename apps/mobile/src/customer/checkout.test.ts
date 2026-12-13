import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../api/client", () => ({ apiJson: vi.fn() }));
import { apiJson } from "../api/client";
import { cartReady, readCheckout, refreshReview, selectReview } from "./checkout";
import type { CustomerCart } from "./cart";
import type { AddressBook } from "./addresses";
const id = "00000000-0000-4000-8000-000000000001";
const productId = "00000000-0000-4000-8000-000000000002";
const cart: CustomerCart = { version: 3, canCheckout: true, subtotalToman: "9007199254740993", items: [{ productId, quantity: 1, status: "available", product: { id: productId, title: "اثر", priceToman: "9007199254740993", coverImageId: null }, lineSubtotalToman: "9007199254740993" }] };
const book: AddressBook = { version: 2, addresses: [{ id, recipientName: "گیرنده", recipientPhone: "+989121234567", province: "تهران", city: "تهران", postalCode: "0123456789", fullAddress: "نشانی آزمون", isDefault: true }] };
beforeEach(() => vi.mocked(apiJson).mockReset());
describe("native read-only checkout", () => {
  it("reads only the authenticated cart and address book", async () => {
    vi.mocked(apiJson).mockResolvedValueOnce(cart).mockResolvedValueOnce(book);
    expect(await readCheckout("token")).toEqual({ cart, book });
    expect(apiJson).toHaveBeenNthCalledWith(1, "/api/v1/customer/cart", "token", { signal: undefined });
    expect(apiJson).toHaveBeenNthCalledWith(2, "/api/v1/customer/addresses", "token", { signal: undefined });
    expect(apiJson).toHaveBeenCalledTimes(2);
  });
  it("requires an explicit address and preserves exact monetary values", () => {
    const review = selectReview({ cart, book }, id);
    expect(review.subtotalToman).toBe("9007199254740993");
    expect(review.cartVersion).toBe(3);
    expect(review.addressBookVersion).toBe(2);
    expect(() => selectReview({ cart, book }, productId)).toThrow();
    expect(() => selectReview({ cart, book: { version: 0, addresses: [] } }, id)).toThrow();
  });
  it("rejects unavailable carts, zero amounts and exhausted address revisions", () => {
    expect(cartReady({ ...cart, canCheckout: false })).toBe(false);
    expect(cartReady({ ...cart, subtotalToman: "0" })).toBe(false);
    expect(() => selectReview({ cart, book: { ...book, version: 2147483647 } }, id)).toThrow();
  });
  it("re-reads both snapshots before displaying a review", async () => {
    vi.mocked(apiJson).mockResolvedValueOnce(cart).mockResolvedValueOnce(book);
    const review = selectReview({ cart, book }, id);
    expect(await refreshReview("token", review)).toEqual(review);
  });
  it("rejects changed prices even with the same cart revision", async () => {
    const changed = { ...cart, subtotalToman: "10", items: [{ ...cart.items[0]!, product: { ...cart.items[0]!.product!, priceToman: "10" }, lineSubtotalToman: "10" }] };
    vi.mocked(apiJson).mockResolvedValueOnce(changed).mockResolvedValueOnce(book);
    await expect(refreshReview("token", selectReview({ cart, book }, id))).rejects.toThrow();
  });
  it("rejects changed address and revision or invalid API responses", async () => {
    vi.mocked(apiJson).mockResolvedValueOnce(cart).mockResolvedValueOnce({ ...book, version: 3, addresses: [{ ...book.addresses[0]!, city: "قم" }] });
    await expect(refreshReview("token", selectReview({ cart, book }, id))).rejects.toThrow();
    vi.mocked(apiJson).mockReset().mockResolvedValueOnce(cart).mockResolvedValueOnce(null);
    await expect(readCheckout("token")).rejects.toThrow();
  });
});
