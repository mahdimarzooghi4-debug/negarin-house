import { apiJson } from "../api/client";
import { isUuid } from "../customer/commerce-types";

export const profileFields = ["displayName", "biography", "craft", "city"] as const;
export type ProfileFields = Record<typeof profileFields[number], string>;
export type ArtistPublicProfile = ProfileFields & { artistId: string; version: number; published: boolean };
export const fieldLabels = { displayName: "نام نمایشی", biography: "درباره هنرمند", craft: "رشته هنری", city: "شهر" };
export function fieldLimit(key: typeof profileFields[number]): number { return key === "biography" ? 2000 : 100; }
const forbidden = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u;
function validField(key: typeof profileFields[number], value: string): boolean {
  return !forbidden.test(value) && (key === "biography" || !/[\n\r\t]/.test(value)) && value.trim().length <= fieldLimit(key);
}
export function normalizeProfile(fields: ProfileFields): ProfileFields {
  for (const key of profileFields) if (typeof fields[key] !== "string" || !validField(key, fields[key]) || !fields[key].trim()) throw new Error("تمام فیلدهای معرفی هنرمند را با مقدار معتبر تکمیل کنید.");
  return { displayName: fields.displayName.trim(), biography: fields.biography.trim(), craft: fields.craft.trim(), city: fields.city.trim() };
}
export function parseOwnProfile(value: unknown, artistId: string): ArtistPublicProfile | null {
  if (!isUuid(artistId) || !value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (Object.keys(raw).some(key => !["artistId", "version", "published", ...profileFields].includes(key)) ||
      raw.artistId !== artistId || !Number.isInteger(raw.version) || Number(raw.version) < 0 || Number(raw.version) > 2147483647 ||
      typeof raw.published !== "boolean" || !profileFields.every(key => typeof raw[key] === "string" && validField(key, raw[key]) && raw[key] === raw[key].trim() && (!raw.published || raw[key].length > 0))) return null;
  return { artistId, version: Number(raw.version), published: raw.published, displayName: raw.displayName as string,
    biography: raw.biography as string, craft: raw.craft as string, city: raw.city as string };
}
const path = "/api/v1/artist/public-profile";
const active = new Set<string>();
export async function readOwnProfile(token: string, artistId: string, signal?: AbortSignal): Promise<ArtistPublicProfile> {
  if (!isUuid(artistId)) throw new Error("شناسه حساب هنرمند معتبر نیست.");
  const profile = parseOwnProfile(await apiJson(path, token, { signal }), artistId);
  if (!profile) throw new Error("پاسخ صفحه عمومی هنرمند معتبر نیست.");
  return profile;
}
export function sameFields(a: ProfileFields, b: ProfileFields): boolean { return profileFields.every(key => a[key] === b[key]); }
function sameProfile(a: ArtistPublicProfile, b: ArtistPublicProfile): boolean {
  return a.artistId === b.artistId && a.version === b.version && a.published === b.published && sameFields(a, b);
}
export type ProfileIntent = { kind: "save"; fields: ProfileFields } | { kind: "publication"; published: boolean };
export async function changeOwnProfile(token: string, previous: ArtistPublicProfile, intent: ProfileIntent, signal?: AbortSignal): Promise<ArtistPublicProfile> {
  if (!parseOwnProfile(previous, previous.artistId) || previous.version >= 2147483647 || signal?.aborted || active.has(previous.artistId)) throw new Error("ابتدا وضعیت معتبر حساب را دریافت کنید.");
  const fields = intent.kind === "save" ? normalizeProfile(intent.fields) : previous;
  const published = intent.kind === "save" ? false : intent.published;
  if (intent.kind === "publication") {
    if (published === previous.published) throw new Error("وضعیت انتشار تغییر نکرده است.");
    if (published) normalizeProfile(previous);
  } else if (sameFields(previous, fields)) throw new Error("متن تغییر نکرده است.");
  active.add(previous.artistId);
  try {
    const current = await readOwnProfile(token, previous.artistId, signal);
    if (!sameProfile(previous, current) || signal?.aborted) throw new Error("اطلاعات تغییر کرده است؛ دوباره بررسی کنید.");
    const body = intent.kind === "save" ? { version: current.version, ...normalizeProfile(fields) } : { version: current.version, published };
    const ack = parseOwnProfile(await apiJson(path + (intent.kind === "save" ? "" : "/publication"), token, {
      method: intent.kind === "save" ? "PUT" : "POST", body: JSON.stringify(body)
    }), previous.artistId);
    if (!ack || ack.version !== current.version + 1 || ack.published !== published || !sameFields(ack, fields)) throw new Error("نتیجه عملیات تأیید نشد.");
    const fresh = await readOwnProfile(token, previous.artistId, signal);
    if (!sameProfile(ack, fresh)) throw new Error("اطلاعات تغییر کرده است؛ دوباره بررسی کنید.");
    return fresh;
  } finally { active.delete(previous.artistId); }
}
