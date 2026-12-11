import type { DeliverableLease } from "./artist-services";

export type DeliverablePreview = {kind:"text";text:string;expiresAt:number}|{kind:"image";uri:string;expiresAt:number};
type StreamReader = {read():Promise<{done:boolean;value?:Uint8Array}>;cancel():Promise<void>;releaseLock():void};
type FileResponse = {ok:boolean;status:number;redirected:boolean;headers:{get(name:string):string|null};body:{getReader():StreamReader}|null};
export type FileFetch = (url:string,options:{method:"GET";credentials:"omit";redirect:"error";cache:"no-store";headers:Record<string,string>;signal:AbortSignal})=>Promise<FileResponse>;
function check(condition:unknown):asserts condition{if(!condition)throw new Error("محتوای فایل تحویلی معتبر یا در دسترس نیست.");}
function active(lease:DeliverableLease,signal:AbortSignal){check(!signal.aborted&&Date.now()<lease.expiresAt);}
function base64(bytes:Uint8Array){
  let binary="";
  for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(binary);
}
export function decodeDeliverable(bytes:Uint8Array,lease:DeliverableLease):DeliverablePreview{
  const {file,expiresAt}=lease;
  check(bytes.length===file.byteLength&&bytes.length>0&&Date.now()<expiresAt);
  if(file.contentType==="image/webp"){
    check(bytes.length<=5*1024*1024&&bytes.length>=12&&String.fromCharCode(...bytes.subarray(0,4))==="RIFF"&&String.fromCharCode(...bytes.subarray(8,12))==="WEBP");
    return {kind:"image",uri:"data:image/webp;base64,"+base64(bytes),expiresAt};
  }
  check(file.contentType==="text/plain; charset=utf-8"&&bytes.length<=1024*1024);
  const text=new TextDecoder("utf-8",{fatal:true}).decode(bytes);
  const roundtrip=new TextEncoder().encode(text);
  check(roundtrip.length===bytes.length&&roundtrip.every((b,i)=>b===bytes[i])&&text.trim()&&
    !/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(text));
  return {kind:"text",text,expiresAt};
}
// Bounded streaming; never sends the Artist token to object storage.
// The URL is used only for this request. The caller cancels on expiry/background/unmount.
export async function fetchDeliverablePreview(lease:DeliverableLease,transport:FileFetch,signal:AbortSignal):Promise<DeliverablePreview>{
  active(lease,signal);
  const expected=lease.file.byteLength,limit=lease.file.contentType==="image/webp"?5*1024*1024:1024*1024;
  check(Number.isSafeInteger(expected)&&expected>0&&expected<=limit);
  const response=await transport(lease.url,{method:"GET",credentials:"omit",redirect:"error",cache:"no-store",headers:{Accept:lease.file.contentType,"Cache-Control":"no-store"},signal});
  active(lease,signal);
  check(response.ok&&response.status===200&&!response.redirected&&response.body);
  const reader=response.body.getReader();
  let finished=false;
  try{
    const type=response.headers.get("content-type")?.toLowerCase().replace(/\s/g,"");
    check(type===lease.file.contentType.replace(/\s/g,""));
    const length=response.headers.get("content-length");
    check(length===null||(/^[1-9]\d*$/.test(length)&&Number(length)===expected));
    const bytes=new Uint8Array(expected);let offset=0;
    while(true){
      active(lease,signal);
      const chunk=await reader.read();
      active(lease,signal);
      if(chunk.done){finished=true;break;}
      check(chunk.value&&chunk.value.length>0&&offset+chunk.value.length<=expected);
      bytes.set(chunk.value,offset);offset+=chunk.value.length;
    }
    check(offset===expected);
    return decodeDeliverable(bytes,lease);
  }finally{
    if(!finished)try{await reader.cancel();}catch{/* cancellation is best effort */}
    reader.releaseLock();
  }
}
