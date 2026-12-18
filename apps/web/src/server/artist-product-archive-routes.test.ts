import {afterEach,describe,expect,it,vi} from "vitest";
import {NextRequest} from "next/server";
import {POST as archive} from "../app/api/artist/products/[id]/archive/route";
import {POST as restore} from "../app/api/artist/products/[id]/restore/route";

const id="6ecbe8a8-19b1-42b8-a773-0bd83d4b14be",token="A".repeat(43);
const request=(origin="https://web.example",body?:string,query="",session=true)=>new NextRequest("https://web.example/api/artist/products/"+id+"/archive"+query,
 {method:"POST",headers:{origin,...(session?{cookie:"negarin_session="+token}:{}),...(body===undefined?{}:{"Content-Type":"application/json"})},body});
const params=(value=id)=>({params:Promise.resolve({id:value})});
afterEach(()=>vi.unstubAllGlobals());

describe("artist product archive/restore web actions",()=>{
 it("binds each action to the same canonical product and signed-in session with no command body",async()=>{
  for(const [handler,op] of [[archive,"archive"],[restore,"restore"]] as const){
   const upstream=vi.fn(async(url:string,init:RequestInit)=>{
    expect(new URL(url).pathname).toBe("/api/v1/artist/products/"+id+"/"+op);
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer "+token);
    expect(init.method).toBe("POST");
    expect(init.body).toBeUndefined();
    return Response.json({id,archivedAt:op==="archive"?"2026-10-04T10:00:00.000Z":null},{status:201});
   });
   vi.stubGlobal("fetch",upstream);
   const r=await handler(request(),params(id.toUpperCase()));
   expect(r.status).toBe(201);
   expect(r.headers.get("cache-control")).toBe("no-store");
   expect(upstream).toHaveBeenCalledTimes(1);
  }
 });
 it("does not execute without this origin, owned-route shape, no input fields, and session",async()=>{
  const upstream=vi.fn();vi.stubGlobal("fetch",upstream);
  expect((await archive(request("https://foreign.example"),params())).status).toBe(403);
  expect((await archive(request(),params("invalid"))).status).toBe(404);
  expect((await restore(request("https://web.example","{}"),params())).status).toBe(400);
  expect((await archive(request("https://web.example",undefined,"?force=true"),params())).status).toBe(400);
  expect((await restore(request("https://web.example",undefined,"",false),params())).status).toBe(401);
  expect(upstream).not.toHaveBeenCalled();
 });
 it("preserves backend concealment for an unowned product",async()=>{
  vi.stubGlobal("fetch",vi.fn(async()=>new Response(null,{status:404})));
  expect((await archive(request(),params())).status).toBe(404);
 });
});
