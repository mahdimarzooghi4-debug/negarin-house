import {afterEach,describe,expect,it,vi} from "vitest";
import {NextRequest} from "next/server";
import {GET} from "../app/api/artist/products/[id]/inventory-history/route";
import {parseArtistInventoryHistory} from "../features/artist-mobile/inventory-history-data";

const id="6ecbe8a8-19b1-42b8-a773-0bd83d4b14be",other="6ecbe8a8-19b1-42b8-a773-0bd83d4b14bf", token="A".repeat(43);
const request=(authorized=true)=>new NextRequest("https://web.example/api/artist/products/"+id+"/inventory-history",{headers:authorized?{cookie:"negarin_session="+token}:{}});
const params=(value=id)=>({params:Promise.resolve({id:value})});
const event={previousQuantity:3,stockQuantity:0,inventoryVersion:2,createdAt:"2026-10-04T10:00:00.000Z"};
afterEach(()=>vi.unstubAllGlobals());

describe("artist inventory history web read",()=>{
 it("binds exact owned product and server session, strips unrelated backend fields",async()=>{
  const upstream=vi.fn(async(url:string,init:RequestInit)=>{
   expect(new URL(url).pathname).toBe("/api/v1/artist/products/"+id+"/inventory-history");
   expect(new Headers(init.headers).get("authorization")).toBe("Bearer "+token);
   expect(init.method).toBe("GET");
   return Response.json([{...event,id:other,reason:"private fixture"}]);
  });
  vi.stubGlobal("fetch",upstream);
  const r=await GET(request(),params(id.toUpperCase()));
  expect(r.status).toBe(200);
  expect(r.headers.get("cache-control")).toBe("no-store");
  expect(await r.json()).toStrictEqual({productId:id,events:[event]});
  expect(upstream).toHaveBeenCalledTimes(1);
 });
 it("does not fetch an invalid ID or without a verified browser session",async()=>{
  const upstream=vi.fn();vi.stubGlobal("fetch",upstream);
  expect((await GET(request(),params("invalid"))).status).toBe(404);
  expect((await GET(request(false),params())).status).toBe(401);
  expect(upstream).not.toHaveBeenCalled();
 });
 it("preserves backend denies for a foreign product and refuses malformed history",async()=>{
  vi.stubGlobal("fetch",vi.fn(async()=>Response.json([event],{status:404})));
  const denied=await GET(request(),params());
  expect(denied.status).toBe(404);
  expect(await denied.json()).toStrictEqual({error:"not-available"});
  vi.stubGlobal("fetch",vi.fn(async()=>Response.json([event,event])));
  expect((await GET(request(),params())).status).toBe(503);
  expect(parseArtistInventoryHistory({productId:other,events:[event]},id)).toBeNull();
 });
});
