import { isUuid } from "./commerce-types";
import { apiJson } from "../api/client";
import { parseProductPage } from "./catalog";
import { parseProductImageRead } from "../domain/product-media";
export type RelatedProduct={id:string;title:string;priceToman:string;availability:"in_stock"|"out_of_stock"};
export function parseRelatedProduct(value:unknown):RelatedProduct|null{
 const item=record(value);if(!item||!isUuid(item.id)||typeof item.title!=="string"||!item.title.trim()||typeof item.priceToman!=="string"||!/^(0|[1-9]\d{0,18})$/.test(item.priceToman)||BigInt(item.priceToman)>9223372036854775807n||!["in_stock","out_of_stock"].includes(String(item.availability)))return null;
 return {id:item.id,title:item.title,priceToman:item.priceToman,availability:item.availability as RelatedProduct["availability"]};
}

export type PublicArtist={artistId:string;displayName:string;biography:string;craft:string;city:string};
export type PublicStory={videoId?:string|null;product?:RelatedProduct|null;imageId?:string|null;id:string;title:string;body:string;publishedAt:string;profile:PublicArtist};
export type ContentPage<T>={page:number;pageSize:number;hasMore:boolean;items:T[]};
function record(v:unknown){return v!==null&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:null;}
export function parsePublicArtist(value:unknown):PublicArtist|null{
 const p=record(value),keys=["artistId","displayName","biography","craft","city"];
 if(!p||Object.keys(p).some(k=>!keys.includes(k))||!isUuid(p.artistId))return null;
 for(const key of keys.slice(1)){if(typeof p[key]!=="string"||!String(p[key]).trim()||String(p[key]).length>(key==="biography"?2000:100))return null;}
 return {artistId:p.artistId,displayName:p.displayName as string,biography:p.biography as string,craft:p.craft as string,city:p.city as string};
}
export function parsePublicStory(value:unknown):PublicStory|null{
 const s=record(value);if(!s||Object.keys(s).some(k=>!["id","title","body","publishedAt","profile","imageId","videoId","product"].includes(k))||!isUuid(s.id)||typeof s.title!=="string"||!s.title.trim()||s.title.length>200||typeof s.body!=="string"||!s.body.trim()||s.body.length>10000||typeof s.publishedAt!=="string")return null;
 if(s.videoId!==undefined&&s.videoId!==null&&!isUuid(s.videoId))return null;
 if(s.imageId!==undefined&&s.imageId!==null&&!isUuid(s.imageId))return null;
 const date=new Date(s.publishedAt);if(!Number.isFinite(date.getTime())||date.toISOString()!==s.publishedAt)return null;
 const product=s.product===null||s.product===undefined?null:parseRelatedProduct(s.product);if(s.product!==null&&s.product!==undefined&&!product)return null;
 const profile=parsePublicArtist(s.profile);return profile?{id:s.id,title:s.title,body:s.body,publishedAt:s.publishedAt,profile,...(s.videoId===undefined?{}:{videoId:s.videoId as string|null}),...(s.product===undefined?{}:{product}),...(s.imageId===undefined?{}:{imageId:s.imageId as string|null})}:null;
}
function parsePage<T>(value:unknown,page:number,size:number,parse:(item:unknown)=>T|null,key:(item:T)=>string):ContentPage<T>|null{
 const p=record(value);if(!p||p.page!==page||p.pageSize!==size||typeof p.hasMore!=="boolean"||!Array.isArray(p.items)||p.items.length>size||(p.hasMore&&p.items.length!==size))return null;
 const items=p.items.map(parse);if(items.some(item=>item===null))return null;
 const parsed=items as T[];if(new Set(parsed.map(item=>key(item).toLowerCase())).size!==parsed.length)return null;
 return {page,pageSize:size,hasMore:p.hasMore,items:parsed};
}
export function parseArtistPage(value:unknown,page:number,size:number){return parsePage(value,page,size,parsePublicArtist,item=>item.artistId);}
export function parseStoryPage(value:unknown,page:number,size:number){return parsePage(value,page,size,parsePublicStory,item=>item.id);}
export function parseArtistProducts(value:unknown,page:number,size:number){if(size!==10)throw new Error("اندازه صفحه معتبر نیست.");return parseProductPage(value,page);}

const root = "/api/v1/catalog";
function query(page: number): string {
 if (!Number.isInteger(page) || page < 1 || page > 1000) throw new Error("شماره صفحه معتبر نیست.");
 return "?page=" + page + "&pageSize=10";
}
export async function readStories(page: number, artistId?: string, signal?: AbortSignal): Promise<ContentPage<PublicStory>> {
 if (artistId !== undefined && !isUuid(artistId)) throw new Error("شناسه هنرمند معتبر نیست.");
 const path = artistId ? root + "/artists/" + artistId + "/stories" : root + "/stories";
 const result = parseStoryPage(await apiJson(path + query(page), null, { signal }), page, 10);
 if (!result || (artistId && result.items.some(item => item.profile.artistId !== artistId))) throw new Error("فهرست روایت‌ها معتبر نیست.");
 return result;
}
export async function readStory(id: string, signal?: AbortSignal): Promise<PublicStory> {
 if (!isUuid(id)) throw new Error("شناسه روایت معتبر نیست.");
 const story = parsePublicStory(await apiJson(root + "/stories/" + id, null, { signal }));
 if (!story || story.id !== id) throw new Error("اطلاعات روایت معتبر نیست.");
 return story;
}
export async function readArtist(id: string, signal?: AbortSignal): Promise<PublicArtist> {
 if (!isUuid(id)) throw new Error("شناسه هنرمند معتبر نیست.");
 const artist = parsePublicArtist(await apiJson(root + "/artists/" + id, null, { signal }));
 if (!artist || artist.artistId !== id) throw new Error("اطلاعات هنرمند معتبر نیست.");
 return artist;
}
export async function readArtistProducts(id: string, page: number, signal?: AbortSignal) {
 if (!isUuid(id)) throw new Error("شناسه هنرمند معتبر نیست.");
 return parseArtistProducts(await apiJson(root + "/artists/" + id + "/products" + query(page), null, { signal }), page, 10);
}
export async function readStoryImage(story: PublicStory, allowInsecureHttp: boolean, signal?: AbortSignal) {
 if (!isUuid(story.id) || !isUuid(story.imageId)) throw new Error("شناسه تصویر معتبر نیست.");
 const image = parseProductImageRead(await apiJson(root + "/stories/" + story.id + "/images/" + story.imageId, null, { signal }), story.imageId, allowInsecureHttp);
 if (!image) throw new Error("تصویر روایت معتبر نیست.");
 return image;
}
