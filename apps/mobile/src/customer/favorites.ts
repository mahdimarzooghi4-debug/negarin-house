import { isUuid } from "./commerce-types";
import { apiJson } from "../api/client";
export type FavoriteProduct={id:string;title:string;category:string|null;priceToman:string;coverImageId:string|null;availability:"in_stock"|"out_of_stock"};
export type Favorites={version:number;items:{productId:string;savedAt:string;product:FavoriteProduct|null}[]};
export function parseFavorites(value:unknown):Favorites|null{
  if(!value||typeof value!=="object"||Array.isArray(value))return null;
  const raw=value as Record<string,unknown>;
  if(!Number.isInteger(raw.version)||(raw.version as number)<0||(raw.version as number)>2147483647||!Array.isArray(raw.items)||raw.items.length>100)return null;
  const items:Favorites["items"]=[];
  for(const entry of raw.items){
    if(!entry||typeof entry!=="object"||Array.isArray(entry))return null;
    const item=entry as Record<string,unknown>;
    if(!isUuid(item.productId)||typeof item.savedAt!=="string"||!Number.isFinite(Date.parse(item.savedAt))||new Date(item.savedAt).toISOString()!==item.savedAt||items.some(i=>i.productId.toLowerCase()===String(item.productId).toLowerCase()))return null;
    let product:FavoriteProduct|null=null;
    if(item.product!==null){
      if(!item.product||typeof item.product!=="object"||Array.isArray(item.product))return null;
      const p=item.product as Record<string,unknown>;
      if(p.id!==item.productId||typeof p.title!=="string"||!p.title.trim()||(p.category!==null&&typeof p.category!=="string")||typeof p.priceToman!=="string"||!/^(0|[1-9]\d{0,18})$/.test(p.priceToman)||BigInt(p.priceToman)>9223372036854775807n||(p.coverImageId!==null&&!isUuid(p.coverImageId))||!["in_stock","out_of_stock"].includes(String(p.availability)))return null;
      product={id:item.productId,title:p.title,category:p.category as string|null,priceToman:p.priceToman,coverImageId:p.coverImageId as string|null,availability:p.availability as FavoriteProduct["availability"]};
    }
    items.push({productId:item.productId,savedAt:item.savedAt,product});
  }
  return {version:raw.version as number,items};
}

const path = "/api/v1/customer/favorites";
const inFlight = new Set<string>();
export async function readFavorites(token: string, signal?: AbortSignal): Promise<Favorites> {
  const value = parseFavorites(await apiJson(path, token, { signal }));
  if (!value) throw new Error("فهرست ذخیره‌شده‌ها معتبر نیست.");
  return value;
}
function membership(value: Favorites): Map<string, string> {
  return new Map(value.items.map(item => [item.productId.toLowerCase(), item.savedAt]));
}
function sameMembership(a: Favorites, b: Favorites): boolean {
  const left = membership(a), right = membership(b);
  return left.size === right.size && [...left].every(([id, date]) => right.get(id) === date);
}
export function canChangeFavorite(value: Favorites, productId: string, saved: boolean): boolean {
  if (!isUuid(productId) || !Number.isInteger(value.version) || value.version < 0 || value.version >= 2147483647) return false;
  const exists = membership(value).has(productId.toLowerCase());
  return saved ? !exists && value.items.length < 100 : exists;
}
// Only called for an explicit add/remove. Live product metadata may change independently;
// compare membership and savedAt rather than treating public price/stock as a book revision.
export async function changeFavorite(token: string, previous: Favorites, productId: string, saved: boolean, signal?: AbortSignal): Promise<Favorites> {
  if (!canChangeFavorite(previous, productId, saved) || signal?.aborted || inFlight.has(token)) throw new Error("درخواست ذخیره‌شده‌ها معتبر نیست.");
  inFlight.add(token);
  try {
    const current = await readFavorites(token, signal);
    if (current.version !== previous.version || !sameMembership(previous, current) || !canChangeFavorite(current, productId, saved) || signal?.aborted) throw new Error("فهرست تغییر کرده است؛ دوباره بررسی کنید.");
    const ack = parseFavorites(await apiJson(path + "/" + productId.toLowerCase(), token, { method: saved ? "PUT" : "DELETE", body: JSON.stringify({ version: current.version }) }));
    if (!ack || ack.version !== current.version + 1) throw new Error("نتیجه تغییر تأیید نشد.");
    const expected = membership(current), actual = membership(ack), id = productId.toLowerCase();
    if (saved) {
      const date = actual.get(id);
      if (!date) throw new Error("اثر ذخیره نشده است.");
      expected.set(id, date);
    } else expected.delete(id);
    if (expected.size !== actual.size || [...expected].some(([key, date]) => actual.get(key) !== date)) throw new Error("نتیجه تغییر فهرست معتبر نیست.");
    const fresh = await readFavorites(token, signal);
    if (fresh.version !== ack.version || !sameMembership(ack, fresh)) throw new Error("فهرست تغییر کرده است؛ دوباره بررسی کنید.");
    return fresh;
  } finally { inFlight.delete(token); }
}
