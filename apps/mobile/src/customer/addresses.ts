import { apiJson } from "../api/client";
import { isUuid, type AddressFields } from "./commerce-types";
export type CustomerAddress = AddressFields & { id: string; isDefault: boolean };
export type AddressBook = { version: number; addresses: CustomerAddress[] };
export const emptyAddress: AddressFields = { recipientName: "", recipientPhone: "", province: "", city: "", postalCode: "", fullAddress: "" };
const limits = { recipientName: 200, province: 100, city: 100, fullAddress: 2000 } as const;
const fieldKeys = Object.keys(emptyAddress) as (keyof AddressFields)[];
function digits(value: string) { return value.replace(/[۰-۹٠-٩]/g, d => String(d.charCodeAt(0) - (d >= "۰" ? 1776 : 1632))); }
function sameFields(a: AddressFields, b: AddressFields) { return fieldKeys.every(key => a[key] === b[key]); }
function record(value: unknown): Record<string, unknown> | null { return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null; }
export function normalizeAddress(value: AddressFields): AddressFields {
  const result = { ...emptyAddress };
  for (const key of Object.keys(limits) as (keyof typeof limits)[]) {
    const raw = value[key];
    if (typeof raw !== "string" || !raw.trim() || raw.trim().length > limits[key] || Array.from(raw).some(c => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)) throw new Error("نام و نشانی را بررسی کنید.");
    result[key] = raw.trim();
  }
  if (typeof value.recipientPhone !== "string" || typeof value.postalCode !== "string" || value.recipientPhone.length > 32 || value.postalCode.length > 32) throw new Error("شماره همراه و کد پستی را بررسی کنید.");
  let phone = digits(value.recipientPhone.trim());
  if (/^09\d{9}$/.test(phone)) phone = "+98" + phone.slice(1);
  const postalCode = digits(value.postalCode.trim());
  if (!/^\+989\d{9}$/.test(phone) || !/^\d{10}$/.test(postalCode)) throw new Error("شماره همراه و کد پستی را بررسی کنید.");
  return { ...result, recipientPhone: phone, postalCode };
}
export function parseAddressBook(value: unknown): AddressBook | null {
  const raw = record(value);
  if (!raw || typeof raw.version !== "number" || !Number.isInteger(raw.version) || raw.version < 0 || raw.version > 2147483647 || !Array.isArray(raw.addresses) || raw.addresses.length > 20) return null;
  const addresses: CustomerAddress[] = [];
  for (const entry of raw.addresses) {
    const a = record(entry);
    if (!a || !isUuid(a.id) || typeof a.isDefault !== "boolean" || fieldKeys.some(key => typeof a[key] !== "string") || addresses.some(x => x.id.toLowerCase() === String(a.id).toLowerCase())) return null;
    const fields = Object.fromEntries(fieldKeys.map(key => [key, a[key]])) as AddressFields;
    try {
      const normalized = normalizeAddress(fields);
      if (!sameFields(fields, normalized)) return null;
      addresses.push({ ...normalized, id: a.id, isDefault: a.isDefault });
    } catch { return null; }
  }
  if (addresses.filter(a => a.isDefault).length !== (addresses.length ? 1 : 0)) return null;
  return { version: raw.version, addresses };
}
const path = "/api/v1/customer/addresses";
function checked(value: unknown) {
  const book = parseAddressBook(value);
  if (!book) throw new Error("اطلاعات آدرس‌ها معتبر نیست.");
  return book;
}
export async function readAddresses(token: string, signal?: AbortSignal): Promise<AddressBook> {
  return checked(await apiJson(path, token, { signal }));
}
export type AddressAction = { kind: "create"; fields: AddressFields } | { kind: "replace"; id: string; fields: AddressFields } | { kind: "delete" | "default"; id: string };
function sameBook(a: AddressBook, b: AddressBook) {
  return a.version === b.version && a.addresses.length === b.addresses.length && a.addresses.every((x, i) => {
    const y = b.addresses[i];
    return !!y && x.id === y.id && x.isDefault === y.isDefault && sameFields(x, y);
  });
}
export async function changeAddress(token: string, book: AddressBook, action: AddressAction): Promise<AddressBook> {
  if (book.version >= 2147483647) throw new Error("ویرایش آدرس ممکن نیست.");
  const target = action.kind === "create" ? undefined : book.addresses.find(a => a.id === action.id);
  if (action.kind !== "create" && (!isUuid(action.id) || !target)) throw new Error("آدرس معتبر نیست.");
  if (action.kind === "create" && book.addresses.length >= 20) throw new Error("ظرفیت آدرس‌ها تکمیل شده است.");
  const fields = "fields" in action ? normalizeAddress(action.fields) : undefined;
  const endpoint = action.kind === "create" ? path : path + "/" + action.id + (action.kind === "default" ? "/default" : "");
  const method = action.kind === "create" ? "POST" : action.kind === "delete" ? "DELETE" : "PUT";
  const result = checked(await apiJson(endpoint, token, { method, body: JSON.stringify({ version: book.version, ...fields }) }));
  let expected = book.addresses.map(a => ({ ...a }));
  let changed = true;
  if (action.kind === "create") {
    const added = result.addresses.filter(a => !expected.some(x => x.id.toLowerCase() === a.id.toLowerCase()));
    if (added.length !== 1 || !fields || !sameFields(added[0]!, fields)) throw new Error("نتیجه ثبت آدرس نامشخص است؛ تازه‌سازی کنید.");
    expected.push({ ...fields, id: added[0]!.id, isDefault: expected.length === 0 });
  } else if (action.kind === "replace") {
    changed = !sameFields(target!, fields!);
    expected = expected.map(a => a.id === action.id ? { ...a, ...fields! } : a);
  } else if (action.kind === "delete") {
    expected = expected.filter(a => a.id !== action.id);
    if (target!.isDefault && expected.length) expected[0]!.isDefault = true;
  } else {
    changed = !target!.isDefault;
    expected = expected.map(a => ({ ...a, isDefault: a.id === action.id }));
  }
  if (result.version !== book.version + (changed ? 1 : 0) || result.addresses.length !== expected.length || !expected.every(a => result.addresses.some(b => a.id === b.id && a.isDefault === b.isDefault && sameFields(a, b)))) throw new Error("نتیجه تغییر آدرس نیاز به تازه‌سازی دارد.");
  const fresh = await readAddresses(token);
  if (!sameBook(result, fresh)) throw new Error("فهرست آدرس‌ها تغییر کرده است؛ تازه‌سازی کنید.");
  return fresh;
}
