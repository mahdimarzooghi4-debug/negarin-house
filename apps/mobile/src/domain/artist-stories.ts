import * as SecureStore from "expo-secure-store";
import { apiJson, getApiBaseUrl } from "../api/client";
import { parseIdentityContext } from "../auth/identity";
import { parseStoryVideoRead, leaseRemaining, type VideoLease } from "../customer/story-video";
import { parseRelatedProduct, type RelatedProduct, type ContentPage } from "../customer/public-content";
import { isUuid } from "../customer/commerce-types";
import { readOwnProfile, type ArtistPublicProfile } from "./artist-public-profile";

export type StoryText = { title: string; body: string };
export type OwnStory = StoryText & { id: string; artistId: string; version: number; published: boolean; publishedAt: string | null; createdAt: string; imageId: string | null; videoId: string | null; relatedProductId: string | null };
export type StoryWorkspace = { profile: ArtistPublicProfile; stories: OwnStory[]; pendingId: string | null; recoveredId: string | null };
const root = "/api/v1/artist/stories";
const uuid4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const forbidden = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u;
function record(v: unknown): Record<string, unknown> | null { return v !== null && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null; }
function iso(v: unknown): v is string { if (typeof v !== "string") return false; const date = new Date(v); return Number.isFinite(date.getTime()) && date.toISOString() === v; }
export function normalizeStoryText(v: StoryText): StoryText {
  if (typeof v.title !== "string" || typeof v.body !== "string" || !v.title.trim() || !v.body.trim() ||
      v.title.trim().length > 200 || v.body.trim().length > 10000 || /[\n\r\t]/.test(v.title) || forbidden.test(v.title) || forbidden.test(v.body)) throw new Error("عنوان و متن روایت را با مقدار معتبر تکمیل کنید.");
  return { title: v.title.trim(), body: v.body.trim() };
}
export function parseOwnStory(v: unknown, artistId: string): OwnStory | null {
  const x = record(v);
  if (!x || !isUuid(artistId) || x.artistId !== artistId || !isUuid(x.id) || !Number.isInteger(x.version) ||
      Number(x.version) < 1 || Number(x.version) > 2147483647 || typeof x.published !== "boolean" ||
      !iso(x.createdAt) || (x.published ? !iso(x.publishedAt) : x.publishedAt !== null) ||
      ![x.imageId, x.videoId, x.relatedProductId].every(id => id === null || isUuid(id)) ||
      typeof x.title !== "string" || typeof x.body !== "string") return null;
  try { const text = normalizeStoryText({ title: x.title, body: x.body }); if (text.title !== x.title || text.body !== x.body) return null; }
  catch { return null; }
  return { id: x.id, artistId, version: Number(x.version), title: x.title, body: x.body, published: x.published,
    createdAt: x.createdAt, publishedAt: x.publishedAt as string | null, imageId: x.imageId as string | null,
    videoId: x.videoId as string | null, relatedProductId: x.relatedProductId as string | null };
}
export function parseOwnStories(v: unknown, artistId: string): OwnStory[] | null {
  if (!Array.isArray(v) || v.length > 100) return null;
  const list = v.map(x => parseOwnStory(x, artistId));
  if (list.some(x => !x)) return null;
  const valid = list as OwnStory[];
  return new Set(valid.map(x => x.id.toLowerCase())).size === valid.length ? valid : null;
}
export async function readOwnStories(token: string, artistId: string, signal?: AbortSignal): Promise<OwnStory[]> {
  if (!isUuid(artistId)) throw new Error("شناسه حساب معتبر نیست.");
  const list = parseOwnStories(await apiJson(root, token, { signal }), artistId);
  if (!list) throw new Error("فهرست روایت‌ها معتبر نیست.");
  return list;
}
const locks = new Set<string>();
async function scope(token: string, artistId: string, signal?: AbortSignal) {
  const origin = getApiBaseUrl();
  if (!origin || !isUuid(artistId) || signal?.aborted) throw new Error("نشست هنرمند معتبر نیست.");
  const context = parseIdentityContext(await apiJson("/api/v1/identity/context", token, { signal }));
  if (context.activeRole !== "artist" || context.userId !== artistId || signal?.aborted) throw new Error("نشست هنرمند تغییر کرده است.");
  return "negarin.story.v1." + Array.from(origin).map(c => c.charCodeAt(0).toString(16).padStart(4, "0")).join("") + "." + artistId.toLowerCase();
}
async function locked<T>(token: string, artistId: string, signal: AbortSignal | undefined, fn: (key: string) => Promise<T>): Promise<T> {
  const key = await scope(token, artistId, signal);
  if (locks.has(key)) throw new Error("عملیات دیگری در حال انجام است.");
  locks.add(key); try { return await fn(key); } finally { locks.delete(key); }
}
async function pending(key: string) {
  const id = await SecureStore.getItemAsync(key);
  if (id !== null && !uuid4.test(id)) throw new Error("شناسه بازیابی روایت معتبر نیست.");
  return id;
}
export async function readStoryWorkspace(token: string, artistId: string, signal?: AbortSignal): Promise<StoryWorkspace> {
  return locked(token, artistId, signal, async key => {
    const [profile, stories, id] = await Promise.all([readOwnProfile(token, artistId, signal), readOwnStories(token, artistId, signal), pending(key)]);
    if (signal?.aborted) throw new Error("درخواست لغو شد.");
    const found = id !== null && stories.some(story => story.id === id);
    if (found) await SecureStore.deleteItemAsync(key);
    return { profile, stories, pendingId: found ? null : id, recoveredId: found ? id : null };
  });
}
function sameStory(a: OwnStory, b: OwnStory): boolean {
  // Object insertion order is not part of the server snapshot contract.
  return a.id === b.id && a.artistId === b.artistId && a.version === b.version &&
    a.title === b.title && a.body === b.body && a.published === b.published &&
    a.publishedAt === b.publishedAt && a.createdAt === b.createdAt && sameMedia(a, b);
}
function sameMedia(a: OwnStory, b: OwnStory): boolean {
  return a.imageId === b.imageId && a.videoId === b.videoId && a.relatedProductId === b.relatedProductId;
}
export type StoryIntent = { kind: "save"; text: StoryText } | { kind: "publication"; published: boolean };
export async function changeOwnStory(token: string, previous: OwnStory, intent: StoryIntent, signal?: AbortSignal): Promise<OwnStory> {
  const artistId = previous.artistId;
  if (!parseOwnStory(previous, artistId) || previous.version >= 2147483647 || signal?.aborted) throw new Error("روایت معتبر نیست.");
  const text = intent.kind === "save" ? normalizeStoryText(intent.text) : { title: previous.title, body: previous.body };
  const published = intent.kind === "save" ? false : intent.published;
  if (intent.kind === "save" ? text.title === previous.title && text.body === previous.body : published === previous.published) throw new Error("تغییری ثبت نشده است.");
  return locked(token, artistId, signal, async () => {
    const current = (await readOwnStories(token, artistId, signal)).find(x => x.id === previous.id);
    if (!current || !sameStory(current, previous) || signal?.aborted) throw new Error("روایت تغییر کرده است.");
    const body = intent.kind === "save" ? { version: current.version, ...text } : { version: current.version, published };
    const ack = parseOwnStory(await apiJson(root + "/" + current.id + (intent.kind === "publication" ? "/publication" : ""), token, {
      method: intent.kind === "save" ? "PUT" : "POST", body: JSON.stringify(body)
    }), artistId);
    if (!ack || ack.id !== current.id || ack.version !== current.version + 1 || ack.createdAt !== current.createdAt ||
        ack.title !== text.title || ack.body !== text.body || ack.published !== published || !sameMedia(current, ack)) throw new Error("نتیجه عملیات تأیید نشد.");
    const fresh = (await readOwnStories(token, artistId, signal)).find(x => x.id === current.id);
    if (!fresh || !sameStory(ack, fresh)) throw new Error("نتیجه عملیات تأیید نشد.");
    return fresh;
  });
}
// Persist only the UUID, never text or credentials. A retry of version zero on
// the same UUID cannot create a second story, even after an uncertain reply.
export async function createOwnStory(token: string, artistId: string, draft: StoryText, expectedPendingId: string | null, signal?: AbortSignal): Promise<OwnStory> {
  const text = normalizeStoryText(draft);
  return locked(token, artistId, signal, async key => {
    let id = await pending(key);
    if (id !== expectedPendingId || signal?.aborted) throw new Error("ابتدا وضعیت ایجاد روایت را تازه‌سازی کنید.");
    const list = await readOwnStories(token, artistId, signal);
    if (id && list.some(x => x.id === id)) throw new Error("روایت قبلاً ایجاد شده است؛ فهرست را تازه‌سازی کنید.");
    if (list.length >= 100 || signal?.aborted) throw new Error("ایجاد روایت در وضعیت فعلی مجاز نیست.");
    if (!id) {
      const issued = record(await apiJson(root + "/new-id", token, { signal }));
      if (!issued || typeof issued.id !== "string" || !uuid4.test(issued.id) || list.some(x => x.id === issued.id) || signal?.aborted) throw new Error("شناسه روایت معتبر نیست.");
      id = issued.id;
      await SecureStore.setItemAsync(key, id);
      if (await pending(key) !== id) throw new Error("ذخیره شناسه بازیابی تأیید نشد.");
    }
    if (signal?.aborted) throw new Error("درخواست لغو شد.");
    const ack = parseOwnStory(await apiJson(root + "/" + id, token, { method: "PUT", body: JSON.stringify({ version: 0, ...text }) }), artistId);
    if (!ack || ack.id !== id || ack.version !== 1 || ack.published || ack.title !== text.title || ack.body !== text.body ||
        ack.imageId !== null || ack.videoId !== null || ack.relatedProductId !== null) throw new Error("ایجاد روایت تأیید نشد.");
    const fresh = (await readOwnStories(token, artistId, signal)).find(x => x.id === id);
    if (!fresh || !sameStory(ack, fresh)) throw new Error("ایجاد روایت تأیید نشد.");
    await SecureStore.deleteItemAsync(key);
    return fresh;
  });
}

export const maxStoryImageBytes = 5 * 1024 * 1024;
export type StoryImageUploadAsset = { type?: string | null; base64?: string | null };
export function storyImageUploadCommand(story: OwnStory, asset: StoryImageUploadAsset): { version: number; base64: string } | null {
  const base64 = asset.base64;
  if (!parseOwnStory(story, story.artistId) || story.version >= 2147483647 || asset.type !== "image" ||
      typeof base64 !== "string" || base64.length === 0 || base64.length % 4 !== 0 ||
      base64.length > Math.ceil(maxStoryImageBytes / 3) * 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return null;
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  const decodedLength = base64.length / 4 * 3 - padding;
  if (decodedLength < 1 || decodedLength > maxStoryImageBytes) return null;
  return { version: story.version, base64 };
}
export type StoryImageIntent = { kind: "upload"; base64: string } | { kind: "remove" };
export async function changeOwnStoryImage(token: string, previous: OwnStory, intent: StoryImageIntent, signal?: AbortSignal): Promise<OwnStory> {
  const artistId = previous.artistId;
  if (!parseOwnStory(previous, artistId) || previous.version >= 2147483647 || signal?.aborted ||
      (intent.kind === "remove" && !previous.imageId) ||
      (intent.kind === "upload" && !storyImageUploadCommand(previous, { type: "image", base64: intent.base64 }))) {
    throw new Error("تصویر روایت معتبر نیست.");
  }
  return locked(token, artistId, signal, async () => {
    const current = (await readOwnStories(token, artistId, signal)).find(item => item.id === previous.id);
    if (!current || !sameStory(current, previous) || signal?.aborted) throw new Error("روایت تغییر کرده است؛ ابتدا تازه‌سازی کنید.");
    const path = root + "/" + current.id + "/image";
    const ack = parseOwnStory(await apiJson(path, token, {
      method: intent.kind === "upload" ? "POST" : "DELETE",
      body: JSON.stringify(intent.kind === "upload" ? { version: current.version, base64: intent.base64 } : { version: current.version })
    }), artistId);
    if (!ack || ack.id !== current.id || ack.version !== current.version + 1 ||
        ack.createdAt !== current.createdAt || ack.title !== current.title || ack.body !== current.body ||
        ack.published || ack.publishedAt !== null || ack.videoId !== current.videoId ||
        ack.relatedProductId !== current.relatedProductId ||
        (intent.kind === "upload" ? !ack.imageId || ack.imageId === current.imageId : ack.imageId !== null)) {
      throw new Error("نتیجه تغییر تصویر روایت تأیید نشد.");
    }
    const fresh = (await readOwnStories(token, artistId, signal)).find(item => item.id === current.id);
    if (!fresh || !sameStory(ack, fresh)) throw new Error("نتیجه تغییر تصویر روایت تأیید نشد.");
    return fresh;
  });
}


export const maxStoryVideoBytes = 5 * 1024 * 1024;
export type StoryVideoAsset = { type?: string | null; uri: string; fileSize?: number; duration?: number | null };
export function validStoryVideoAsset(asset: StoryVideoAsset): boolean {
  return asset.type === "video" && /^file:\/\/\/[^\u0000-\u0020?#]+$/u.test(asset.uri) &&
    (asset.fileSize === undefined || (Number.isSafeInteger(asset.fileSize) && asset.fileSize > 0 && asset.fileSize <= maxStoryVideoBytes)) &&
    (asset.duration == null || (Number.isFinite(asset.duration) && asset.duration > 0 && asset.duration <= 60000));
}
export function storyVideoUploadCommand(story: OwnStory, base64: string, byteLength: number): {version: number; base64: string} | null {
  if (!Number.isSafeInteger(byteLength) || byteLength < 1 || byteLength > maxStoryVideoBytes ||
      typeof base64 !== "string" || base64.length !== Math.ceil(byteLength / 3) * 4 ||
      !storyImageUploadCommand(story, { type: "image", base64 })) return null;
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  if (base64.length / 4 * 3 - padding !== byteLength) return null;
  return {version: story.version, base64};
}
export type StoryVideoIntent = {kind: "upload"; base64: string; byteLength: number} | {kind: "remove"};
export async function changeOwnStoryVideo(token: string, previous: OwnStory, intent: StoryVideoIntent, signal?: AbortSignal): Promise<OwnStory> {
  const artistId = previous.artistId;
  if (!parseOwnStory(previous, artistId) || previous.version >= 2147483647 || signal?.aborted ||
      (intent.kind === "remove" && !previous.videoId) ||
      (intent.kind === "upload" && !storyVideoUploadCommand(previous, intent.base64, intent.byteLength))) throw new Error("ویدیوی روایت معتبر نیست.");
  return locked(token, artistId, signal, async () => {
    const current = (await readOwnStories(token, artistId, signal)).find(item => item.id === previous.id);
    if (!current || !sameStory(current, previous) || signal?.aborted) throw new Error("روایت تغییر کرده است؛ ابتدا تازه‌سازی کنید.");
    const ack = parseOwnStory(await apiJson(root + "/" + current.id + "/video", token, {
      method: intent.kind === "upload" ? "POST" : "DELETE",
      body: JSON.stringify(intent.kind === "upload" ? {version: current.version, base64: intent.base64} : {version: current.version})
    }), artistId);
    if (!ack || ack.id !== current.id || ack.version !== current.version + 1 || ack.createdAt !== current.createdAt ||
        ack.title !== current.title || ack.body !== current.body || ack.published || ack.publishedAt !== null ||
        ack.imageId !== current.imageId || ack.relatedProductId !== current.relatedProductId ||
        (intent.kind === "upload" ? !ack.videoId || ack.videoId === current.videoId : ack.videoId !== null)) throw new Error("نتیجه تغییر ویدیو تأیید نشد.");
    const fresh = (await readOwnStories(token, artistId, signal)).find(item => item.id === current.id);
    if (!fresh || !sameStory(ack, fresh) || signal?.aborted) throw new Error("نتیجه تغییر ویدیو تأیید نشد.");
    return fresh;
  });
}
export async function readOwnStoryVideo(token: string, story: OwnStory, allowInsecureHttp = false, signal?: AbortSignal): Promise<VideoLease> {
  if (!parseOwnStory(story, story.artistId) || !story.videoId || signal?.aborted) throw new Error("ویدیو معتبر نیست.");
  return locked(token, story.artistId, signal, async () => {
    const current = (await readOwnStories(token, story.artistId, signal)).find(item => item.id === story.id);
    if (!current || !sameStory(current, story) || !current.videoId || signal?.aborted) throw new Error("روایت تغییر کرده است.");
    const started = Date.now();
    const media = parseStoryVideoRead(await apiJson(root + "/" + current.id + "/videos/" + current.videoId, token, {signal}), current.videoId, allowInsecureHttp);
    if (!media || signal?.aborted) throw new Error("ویدیو در دسترس نیست.");
    const lease = {media, expiresAt: started + media.expiresInSeconds * 1000};
    if (!leaseRemaining(lease)) throw new Error("مهلت لینک ویدیو پایان یافته است.");
    return lease;
  });
}

export const eligibleProductPageSize = 10;
export type StoryProductChoice = { page: number; product: RelatedProduct };
function validProductPage(page: number): boolean { return Number.isInteger(page) && page >= 1 && page <= 1000; }
export function parseEligibleProductPage(value: unknown, page: number): ContentPage<RelatedProduct> | null {
  const x = record(value);
  if (!validProductPage(page) || !x || x.page !== page || x.pageSize !== eligibleProductPageSize ||
      typeof x.hasMore !== "boolean" || !Array.isArray(x.items) || x.items.length > eligibleProductPageSize ||
      (x.hasMore && x.items.length !== eligibleProductPageSize)) return null;
  const items = x.items.map(parseRelatedProduct);
  if (items.some(item => item === null)) return null;
  const parsed = items as RelatedProduct[];
  if (new Set(parsed.map(item => item.id.toLowerCase())).size !== parsed.length) return null;
  return {page, pageSize: eligibleProductPageSize, hasMore: x.hasMore, items: parsed};
}
async function eligiblePage(token: string, page: number, signal?: AbortSignal): Promise<ContentPage<RelatedProduct>> {
  if (!validProductPage(page) || signal?.aborted) throw new Error("شماره صفحه معتبر نیست.");
  const result = parseEligibleProductPage(await apiJson(root + "/eligible-products?page=" + page + "&pageSize=" + eligibleProductPageSize, token, {signal}), page);
  if (!result || signal?.aborted) throw new Error("فهرست آثار معتبر نیست.");
  return result;
}
export async function readEligibleStoryProducts(token: string, artistId: string, page: number, signal?: AbortSignal): Promise<ContentPage<RelatedProduct>> {
  return locked(token, artistId, signal, () => eligiblePage(token, page, signal));
}
function sameProduct(a: RelatedProduct, b: RelatedProduct): boolean {
  return a.id === b.id && a.title === b.title && a.priceToman === b.priceToman && a.availability === b.availability;
}
export async function changeOwnStoryProduct(token: string, previous: OwnStory, choice: StoryProductChoice | null, signal?: AbortSignal): Promise<OwnStory> {
  const artistId = previous.artistId;
  if (!parseOwnStory(previous, artistId) || previous.version >= 2147483647 || signal?.aborted ||
      (choice !== null && (!validProductPage(choice.page) || !parseRelatedProduct(choice.product)))) throw new Error("انتخاب اثر معتبر نیست.");
  const productId = choice?.product.id ?? null;
  if (productId === previous.relatedProductId) throw new Error("اثر مرتبط تغییر نکرده است.");
  return locked(token, artistId, signal, async () => {
    const current = (await readOwnStories(token, artistId, signal)).find(item => item.id === previous.id);
    if (!current || !sameStory(current, previous) || signal?.aborted) throw new Error("روایت تغییر کرده است.");
    if (choice) {
      const currentChoice = (await eligiblePage(token, choice.page, signal)).items.find(item => item.id === productId);
      if (!currentChoice || !sameProduct(currentChoice, choice.product)) throw new Error("اثر یا اطلاعات آن تغییر کرده است؛ دوباره انتخاب کنید.");
    }
    if (signal?.aborted) throw new Error("درخواست لغو شد.");
    const ack = parseOwnStory(await apiJson(root + "/" + current.id + "/product", token, {
      method: "PUT", body: JSON.stringify({version: current.version, productId})
    }), artistId);
    if (!ack || ack.id !== current.id || ack.version !== current.version + 1 || ack.createdAt !== current.createdAt ||
        ack.title !== current.title || ack.body !== current.body || ack.published || ack.publishedAt !== null ||
        ack.imageId !== current.imageId || ack.videoId !== current.videoId || ack.relatedProductId !== productId) throw new Error("نتیجه اتصال اثر تأیید نشد.");
    const fresh = (await readOwnStories(token, artistId, signal)).find(item => item.id === current.id);
    if (!fresh || !sameStory(ack, fresh) || signal?.aborted) throw new Error("نتیجه اتصال اثر تأیید نشد.");
    return fresh;
  });
}
