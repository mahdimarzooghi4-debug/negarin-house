import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET as list } from "../app/api/service-partner/assignments/route";
import { GET as detail } from "../app/api/service-partner/assignments/[id]/route";
import { POST as respond } from "../app/api/service-partner/assignments/[id]/response/route";
import { POST as schedule } from "../app/api/service-partner/assignments/[id]/schedule/route";
import { POST as progress } from "../app/api/service-partner/assignments/[id]/execution/route";

afterEach(()=>vi.unstubAllGlobals());
const token="A".repeat(43), id="6ecbe8a8-19b1-42b8-a773-0bd83d4b14be";
function req(url:string,method="GET",body?:unknown,withSession=true){
  return new NextRequest("https://web.example"+url,{method,headers:{"origin":"https://web.example",...(withSession?{"cookie":"negarin_session="+token}:{}),...(body===undefined?{}:{"content-type":"application/json"})},...(body===undefined?{}:{body:JSON.stringify(body)})});
}
describe("service partner assignment web boundary",()=>{
  it("uses bounded pagination and forwards the server session",async()=>{
    const upstream=vi.fn(async(url:string,init:RequestInit)=>{expect(String(url)).toContain("/api/v1/service-partner/assignments?page=2&pageSize=25");expect(new Headers(init.headers).get("authorization")).toBe("Bearer "+token);return new Response('{"items":[]}',{status:200});});
    vi.stubGlobal("fetch",upstream);
    const response=await list(req("/api/service-partner/assignments?page=2&pageSize=25"));
    expect(response.status).toBe(200);expect(response.headers.get("cache-control")).toBe("no-store");expect(upstream).toHaveBeenCalledTimes(1);
  });
  it("rejects malformed queries and IDs before upstream calls",async()=>{
    const upstream=vi.fn();vi.stubGlobal("fetch",upstream);
    for(const url of ["/api/service-partner/assignments?limit=100","/api/service-partner/assignments?page=1&page=2","/api/service-partner/assignments?pageSize=51"])expect((await list(req(url))).status).toBe(400);
    expect((await detail(req("/api/service-partner/assignments/nope"),{params:Promise.resolve({id:"nope"})})).status).toBe(404);
    expect(upstream).not.toHaveBeenCalled();
  });
  it("routes detail and accepted assignment commands through same-origin authenticated requests",async()=>{
    const upstream=vi.fn(async(url:string,init:RequestInit)=>{expect(new Headers(init.headers).get("authorization")).toBe("Bearer "+token);return new Response('{"ok":true}',{status:200});});
    vi.stubGlobal("fetch",upstream);
    expect((await detail(req("/api/service-partner/assignments/"+id),{params:Promise.resolve({id})})).status).toBe(200);
    const commands=[
      {handler:respond,suffix:"/response",body:{version:1,decision:"accepted",summary:"آماده‌ام"}},
      {handler:schedule,suffix:"/schedule",body:{version:1,scheduledStart:"2030-01-01T08:00:00Z",scheduledEnd:"2030-01-01T09:00:00Z",summary:"هماهنگی"}},
      {handler:progress,suffix:"/execution",body:{version:2,action:"start",summary:"شروع اجرا"}}
    ];
    for(const command of commands){
      const response=await command.handler(req("/api/service-partner/assignments/"+id+command.suffix,"POST",command.body),{params:Promise.resolve({id})});
      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toBe("no-store");
    }
    expect(upstream).toHaveBeenCalledTimes(4);
  });
  it("blocks cross-origin or missing-session mutations before contacting the API",async()=>{
    const upstream=vi.fn();vi.stubGlobal("fetch",upstream);
    const cross=new NextRequest("https://web.example/api/service-partner/assignments/"+id+"/response",{method:"POST",headers:{origin:"https://attacker.example",cookie:"negarin_session="+token,"content-type":"application/json"},body:JSON.stringify({version:1,decision:"accepted",summary:"ok"})});
    expect((await respond(cross,{params:Promise.resolve({id})})).status).toBe(403);
    expect((await respond(req("/api/service-partner/assignments/"+id+"/response","POST",{version:1,decision:"accepted",summary:"ok"},false),{params:Promise.resolve({id})})).status).toBe(401);
    expect(upstream).not.toHaveBeenCalled();
  });
});
