import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "../app/api/admin/orders/[id]/trace/route";
import { parseDomesticOrderTraceSummary } from "../features/admin/domestic-order-trace-data";

const id="6ecbe8a8-19b1-42b8-a773-0bd83d4b14be", other="6ecbe8a8-19b1-42b8-a773-0bd83d4b14bf", token="A".repeat(43);
const request=(withSession=true)=>new NextRequest("https://web.example/api/admin/orders/"+id+"/trace",{
 headers:withSession?{cookie:"negarin_session="+token}:{}
});
const params=(selected=id)=>({params:Promise.resolve({id:selected})});
const input={order:{id,status:"placed",paymentStatus:"paid",customerAddress:"private-fixture"},payment:[{bank:"private-fixture"}],
 fulfillment:[{artistUserId:"private-fixture",shipment:{trackingCode:"private-fixture",receipt:{customerUserId:"private-fixture"},issue:{status:"in_review",description:"private-fixture"}}},{shipment:null}]};
const expected={orderId:id,status:"placed",paymentStatus:"paid",artistGroups:2,dispatchReports:1,customerReceipts:1,unresolvedIssues:1};
afterEach(()=>vi.unstubAllGlobals());

describe("existing domestic order trace web read",()=>{
 it("binds the session and selected ID, separates states and omits all private payload fields",async()=>{
  const upstream=vi.fn(async(url:string,init:RequestInit)=>{
   expect(new URL(url).pathname).toBe("/api/v1/admin/orders/"+id+"/trace");
   expect(new Headers(init.headers).get("authorization")).toBe("Bearer "+token);
   expect(init.method).toBe("GET");
   return Response.json(input);
  });
  vi.stubGlobal("fetch",upstream);
  const response=await GET(request(),params(id.toUpperCase()));
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toStrictEqual(expected);
  expect(upstream).toHaveBeenCalledTimes(1);
 });
 it("does not fetch an invalid ID or without a verified browser session",async()=>{
  const upstream=vi.fn();vi.stubGlobal("fetch",upstream);
  expect((await GET(request(),params("invalid"))).status).toBe(404);
  expect((await GET(request(false),params())).status).toBe(401);
  expect(upstream).not.toHaveBeenCalled();
 });
 it("retains authoritative upstream permission denial and conceals an unavailable order",async()=>{
  for(const status of [403,404]){
   vi.stubGlobal("fetch",vi.fn(async()=>Response.json(input,{status})));
   const response=await GET(request(),params());
   expect(response.status).toBe(status);
   expect(await response.json()).toStrictEqual({error:"not-available"});
  }
 });
 it("fails closed on an upstream mismatch or inconsistent browser state",async()=>{
  vi.stubGlobal("fetch",vi.fn(async()=>Response.json({...input,order:{...input.order,id:other}})));
  const response=await GET(request(),params());
  expect(response.status).toBe(503);
  expect(await response.json()).toStrictEqual({error:"not-available"});
  expect(parseDomesticOrderTraceSummary(expected,id)).toStrictEqual(expected);
  expect(parseDomesticOrderTraceSummary(expected,other)).toBeNull();
  expect(parseDomesticOrderTraceSummary({...expected,customerReceipts:2},id)).toBeNull();
 });
});
