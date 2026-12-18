import {afterEach,describe,expect,it,vi} from "vitest";
import {NextRequest} from "next/server";
import {DELETE as clear} from "../app/api/customer/cart/route";

const token="A".repeat(43);
const request=(data:unknown={version:3},origin="https://web.example",query="",session=true)=>new NextRequest("https://web.example/api/customer/cart"+query,{
 method:"DELETE",headers:{origin,"content-type":"application/json",...(session?{cookie:"negarin_session="+token}:{})},body:JSON.stringify(data)
});
afterEach(()=>vi.unstubAllGlobals());

describe("customer cart clear web boundary",()=>{
 it("binds the signed-in customer session and forwards only the confirmed cart revision",async()=>{
  const upstream=vi.fn(async(url:string,init:RequestInit)=>{
   expect(new URL(url).pathname).toBe("/api/v1/customer/cart");
   expect(new Headers(init.headers).get("authorization")).toBe("Bearer "+token);
   expect(init.method).toBe("DELETE");expect(init.body).toBe(JSON.stringify({version:3}));
   return Response.json({version:4,items:[],subtotalToman:"0",canCheckout:false});
  });
  vi.stubGlobal("fetch",upstream);
  const r=await clear(request());
  expect(r.status).toBe(200);expect(r.headers.get("cache-control")).toBe("no-store");
  expect(await r.json()).toStrictEqual({version:4,items:[],subtotalToman:"0",canCheckout:false});
  expect(upstream).toHaveBeenCalledTimes(1);
 });
 it("refuses cross-origin, foreign-account fields, invalid revisions and missing sessions without execution",async()=>{
  const upstream=vi.fn();vi.stubGlobal("fetch",upstream);
  expect((await clear(request({version:3},"https://foreign.example"))).status).toBe(403);
  expect((await clear(request({version:3,userId:"foreign"}))).status).toBe(400);
  expect((await clear(request({version:3},"https://web.example","?user=foreign"))).status).toBe(400);
  expect((await clear(request({version:-1}))).status).toBe(400);
  expect((await clear(request({version:3},"https://web.example","",false))).status).toBe(401);
  expect(upstream).not.toHaveBeenCalled();
 });
 it("does not conceal a stale revision or retry the mutation",async()=>{
  const upstream=vi.fn(async()=>new Response(null,{status:409}));vi.stubGlobal("fetch",upstream);
  expect((await clear(request())).status).toBe(409);
  expect(upstream).toHaveBeenCalledTimes(1);
 });
});
