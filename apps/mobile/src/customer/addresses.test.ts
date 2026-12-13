import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../api/client", () => ({ apiJson: vi.fn() }));
import { apiJson } from "../api/client";
import { changeAddress, normalizeAddress, parseAddressBook } from "./addresses";
const id = "00000000-0000-4000-8000-000000000001";
const other = "00000000-0000-4000-8000-000000000002";
const fields = { recipientName: "گیرنده", recipientPhone: "+989121234567", province: "تهران", city: "تهران", postalCode: "0123456789", fullAddress: "نشانی آزمون" };
const first = { ...fields, id, isDefault: true };
const second = { ...fields, id: other, isDefault: false };
const book = { version: 3, addresses: [first, second] };
beforeEach(() => vi.mocked(apiJson).mockReset());
describe("native address book", () => {
  it("normalizes localized digits and preserves postal leading zero", () => {
    expect(normalizeAddress({ ...fields, recipientPhone: "۰۹۱۲۱۲۳۴۵۶۷", postalCode: "٠١٢٣٤٥٦٧٨٩" })).toEqual(fields);
    expect(() => normalizeAddress({ ...fields, fullAddress: "a\nb" })).toThrow();
  });
  it("rejects duplicated IDs, invalid phone and ambiguous defaults", () => {
    expect(parseAddressBook(book)).toEqual(book);
    expect(parseAddressBook({ ...book, addresses: [first, first] })).toBeNull();
    expect(parseAddressBook({ ...book, addresses: [{ ...first, recipientPhone: "123" }] })).toBeNull();
    expect(parseAddressBook({ ...book, addresses: [first, { ...second, isDefault: true }] })).toBeNull();
  });
  it("creates only after explicit command and verifies authoritative readback", async () => {
    const empty = { version: 0, addresses: [] };
    const next = { version: 1, addresses: [first] };
    vi.mocked(apiJson).mockResolvedValueOnce(next).mockResolvedValueOnce(next);
    expect(await changeAddress("token", empty, { kind: "create", fields })).toEqual(next);
    expect(apiJson).toHaveBeenNthCalledWith(1, "/api/v1/customer/addresses", "token", { method: "POST", body: JSON.stringify({ version: 0, ...fields }) });
    expect(apiJson).toHaveBeenCalledTimes(2);
  });
  it("validates no-op replacement and default promotion on delete", async () => {
    vi.mocked(apiJson).mockResolvedValueOnce(book).mockResolvedValueOnce(book);
    expect(await changeAddress("token", book, { kind: "replace", id, fields })).toEqual(book);
    const next = { version: 4, addresses: [{ ...second, isDefault: true }] };
    vi.mocked(apiJson).mockResolvedValueOnce(next).mockResolvedValueOnce(next);
    expect(await changeAddress("token", book, { kind: "delete", id })).toEqual(next);
  });
  it("fails closed on forged acknowledgement, inconsistent readback and uncertain writes", async () => {
    vi.mocked(apiJson).mockResolvedValueOnce({ version: 4, addresses: [first] });
    await expect(changeAddress("token", book, { kind: "default", id: other })).rejects.toThrow();
    expect(apiJson).toHaveBeenCalledTimes(1);
    const next = { version: 4, addresses: [{ ...first, isDefault: false }, { ...second, isDefault: true }] };
    vi.mocked(apiJson).mockReset().mockResolvedValueOnce(next).mockResolvedValueOnce(book);
    await expect(changeAddress("token", book, { kind: "default", id: other })).rejects.toThrow();
    vi.mocked(apiJson).mockReset().mockRejectedValueOnce(new Error("network lost"));
    await expect(changeAddress("token", book, { kind: "delete", id })).rejects.toThrow();
    expect(apiJson).toHaveBeenCalledTimes(1);
  });
});
