import { isUuid } from "../corporate-buyer/live-data";

type HistoryEvent = Readonly<{ previousQuantity: number; stockQuantity: number; inventoryVersion: number; createdAt: string }>;
export type ArtistInventoryHistory = Readonly<{ productId: string; events: HistoryEvent[] }>;
const row=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const integer=(v:unknown):v is number=>typeof v==="number"&&Number.isInteger(v)&&v>=0&&v<=2_147_483_647;
const iso=(v:unknown):v is string=>typeof v==="string"&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;

export function projectArtistInventoryHistory(value:unknown, productId:string):ArtistInventoryHistory|null{
 if(!isUuid(productId)||!Array.isArray(value)||value.length>100)return null;
 const events:HistoryEvent[]=[];
 let priorVersion=2_147_483_648;
 for(const v of value){
  if(!row(v)||!integer(v.previousQuantity)||!integer(v.stockQuantity)||!integer(v.inventoryVersion)||
   v.inventoryVersion<=0||v.inventoryVersion>=priorVersion||v.previousQuantity===v.stockQuantity||!iso(v.createdAt))return null;
  events.push({previousQuantity:v.previousQuantity,stockQuantity:v.stockQuantity,inventoryVersion:v.inventoryVersion,createdAt:v.createdAt});
  priorVersion=v.inventoryVersion;
 }
 return {productId:productId.toLowerCase(),events};
}
export function parseArtistInventoryHistory(value:unknown, productId:string):ArtistInventoryHistory|null{
 if(!row(value)||value.productId!==productId.toLowerCase())return null;
 return projectArtistInventoryHistory(value.events,productId);
}
