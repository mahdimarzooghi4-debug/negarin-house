import {describe,expect,it,vi} from "vitest";
import {decodeDeliverable,fetchDeliverablePreview,type FileFetch} from "./deliverable-preview";
import type {DeliverableLease} from "./artist-services";
const bytes=new TextEncoder().encode("گزارش\nخدمت");
function lease(data:Uint8Array=bytes,contentType:DeliverableLease["file"]["contentType"]="text/plain; charset=utf-8"):DeliverableLease{
  return {file:{id:"00000000-0000-4000-8000-000000000001",label:"گزارش",contentType,byteLength:data.length,sha256:"a".repeat(64),uploadedExecutionVersion:3,createdAt:"2026-10-04T10:00:00.000Z"},url:"https://private.example.test/file?sig=example",expiresAt:Date.now()+300000};
}
function transport(chunks:Uint8Array[],type="text/plain; charset=utf-8",length:string|null=null,status=200,redirected=false){
  const read=vi.fn(async()=>chunks.length?{done:false,value:chunks.shift()!}:{done:true});
  const cancel=vi.fn(async()=>{}),releaseLock=vi.fn();
  const fetcher=vi.fn<FileFetch>().mockResolvedValue({ok:status===200,status,redirected,headers:{get:name=>name==="content-type"?type:name==="content-length"?length:null},body:{getReader:()=>({read,cancel,releaseLock})}});
  return {fetcher,read,cancel,releaseLock};
}
const signal=()=>new AbortController().signal;
describe("private deliverable preview",()=>{
  it("streams exact bounded bytes without token, cookies, redirect or persistent cache request",async()=>{
    const l=lease(),t=transport([bytes.subarray(0,3),bytes.subarray(3)],l.file.contentType,String(bytes.length));
    expect(await fetchDeliverablePreview(l,t.fetcher,signal())).toEqual({kind:"text",text:"گزارش\nخدمت",expiresAt:l.expiresAt});
    expect(t.fetcher.mock.calls[0]?.[0]).toBe(l.url);
    expect(t.fetcher.mock.calls[0]?.[1]).toMatchObject({method:"GET",credentials:"omit",redirect:"error",cache:"no-store",headers:{Accept:l.file.contentType,"Cache-Control":"no-store"}});
    expect(t.fetcher.mock.calls[0]?.[1].headers).not.toHaveProperty("Authorization");
    expect(t.releaseLock).toHaveBeenCalledOnce();
  });
  it("rejects oversized or truncated streams, invalid headers, redirects and non-200 responses",async()=>{
    const l=lease();
    for(const t of [transport([new Uint8Array(bytes.length+1)]),transport([bytes.subarray(0,1)]),transport([bytes],"text/html"),transport([bytes],l.file.contentType,"999"),transport([bytes],l.file.contentType,null,206),transport([bytes],l.file.contentType,null,200,true)])
      await expect(fetchDeliverablePreview(l,t.fetcher,signal())).rejects.toThrow();
  });
  it("cancels the reader when bytes exceed the expected limit",async()=>{
    const t=transport([new Uint8Array(bytes.length+1)]);
    await expect(fetchDeliverablePreview(lease(),t.fetcher,signal())).rejects.toThrow();
    expect(t.cancel).toHaveBeenCalledOnce();expect(t.releaseLock).toHaveBeenCalledOnce();
  });
  it("blocks expired or aborted requests before transport",async()=>{
    const t=transport([bytes]),controller=new AbortController();controller.abort();
    await expect(fetchDeliverablePreview({...lease(),expiresAt:Date.now()-1},t.fetcher,signal())).rejects.toThrow();
    await expect(fetchDeliverablePreview(lease(),t.fetcher,controller.signal)).rejects.toThrow();
    expect(t.fetcher).not.toHaveBeenCalled();
  });
  it("rejects malformed UTF8, prohibited control text and empty content",()=>{
    for(const data of [new Uint8Array([0xc3,0x28]),new TextEncoder().encode("a\u202eb"),new TextEncoder().encode("  "),new TextEncoder().encode("a\rb")])
      expect(()=>decodeDeliverable(data,lease(data))).toThrow();
  });
  it("accepts only a WebP signature for image preview, not HTML or arbitrary content",()=>{
    const image=new TextEncoder().encode("RIFF1234WEBPdata");
    expect(decodeDeliverable(image,lease(image,"image/webp"))).toMatchObject({kind:"image",uri:"data:image/webp;base64,"+btoa("RIFF1234WEBPdata")});
    const invalid=new TextEncoder().encode("<html>not WebP</html>");
    expect(()=>decodeDeliverable(invalid,lease(invalid,"image/webp"))).toThrow();
  });
});
