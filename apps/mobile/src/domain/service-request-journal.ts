import * as SecureStore from "expo-secure-store";
import { apiJson, getApiBaseUrl } from "../api/client";
import { parseIdentityContext } from "../auth/identity";
import { isUuid } from "../customer/commerce-types";
import { parseCatalogItem, parseServiceRequest, readServiceRequest, type CatalogItem, type ServiceRequest } from "./artist-services";

export type ServiceCommand = {idempotencyKey:string;serviceId:string;description:string};
export type ServiceRecovery = {status:"unresolved"} | {status:"found";request:ServiceRequest};
const root="/api/v1/artist/service-requests";
const locks=new Set<string>();
const keyPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
function record(v:unknown):Record<string,unknown>|null{return v!==null&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:null;}
function assert(ok:unknown,message="اطلاعات درخواست خدمت معتبر نیست."):asserts ok {if(!ok)throw new Error(message);}
export function normalizeServiceDescription(v:unknown):string{
  assert(typeof v==="string"&&v.trim().length>0&&v.trim().length<=2000&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(v),"شرح درخواست باید بین ۱ تا ۲۰۰۰ نویسه و بدون نویسه کنترلی باشد.");
  return v.trim();
}
export function parseServiceCommand(v:unknown):ServiceCommand{
  const x=record(v);assert(x&&Object.keys(x).length===3&&typeof x.idempotencyKey==="string"&&keyPattern.test(x.idempotencyKey)&&isUuid(x.serviceId));
  const description=normalizeServiceDescription(x.description);assert(description===x.description);
  return {idempotencyKey:x.idempotencyKey,serviceId:x.serviceId,description};
}
async function accountKey(token:string,artistId:string,signal?:AbortSignal){
  const origin=getApiBaseUrl();assert(origin&&isUuid(artistId)&&!signal?.aborted);
  const context=parseIdentityContext(await apiJson("/api/v1/identity/context",token,{signal}));
  assert(context.activeRole==="artist"&&context.userId===artistId&&!signal?.aborted);
  return "negarin.service.v1."+Array.from(origin).map(c=>c.charCodeAt(0).toString(16).padStart(4,"0")).join("")+"."+artistId.toLowerCase();
}
async function locked<T>(token:string,artistId:string,signal:AbortSignal|undefined,run:(key:string)=>Promise<T>){
  const key=await accountKey(token,artistId,signal);assert(!locks.has(key),"عملیات دیگری در حال بررسی است.");
  locks.add(key);try{return await run(key);}finally{locks.delete(key);}
}
async function load(key:string):Promise<ServiceCommand|null>{
  const raw=await SecureStore.getItemAsync(key);return raw===null?null:parseServiceCommand(JSON.parse(raw));
}
function same(a:ServiceCommand,b:ServiceCommand){return a.idempotencyKey===b.idempotencyKey&&a.serviceId===b.serviceId&&a.description===b.description;}
async function exactPending(key:string,expected:ServiceCommand){
  const value=await load(key);assert(value&&same(value,expected),"درخواست بازیابی تغییر کرده است؛ دوباره بررسی کنید.");return value;
}
export async function readPendingService(token:string,artistId:string,signal?:AbortSignal){
  return locked(token,artistId,signal,load);
}
export async function prepareServiceRequest(token:string,artistId:string,selected:CatalogItem,description:string,signal?:AbortSignal){
  const item=parseCatalogItem(selected),normalized=normalizeServiceDescription(description);
  return locked(token,artistId,signal,async key=>{
    assert(!await load(key),"ابتدا وضعیت درخواست قبلی را بررسی کنید.");
    const fresh=parseCatalogItem(await apiJson("/api/v1/artist/service-catalog/"+item.id,token,{signal}));
    assert(fresh.id===item.id&&fresh.title===item.title&&fresh.description===item.description&&!signal?.aborted,"خدمت تغییر کرده است؛ دوباره انتخاب کنید.");
    const issued=record(await apiJson(root+"/request-key",token,{signal}));
    const command=parseServiceCommand({idempotencyKey:issued?.idempotencyKey,serviceId:item.id,description:normalized});
    assert(!signal?.aborted);
    await SecureStore.setItemAsync(key,JSON.stringify(command));
    const saved=await load(key);assert(saved&&same(saved,command),"ذخیره امن درخواست تأیید نشد.");
    return saved;
  });
}
function matches(request:ServiceRequest,command:ServiceCommand){return request.serviceId===command.serviceId&&request.description===command.description;}
function sameImmutable(a:ServiceRequest,b:ServiceRequest){return a.id===b.id&&a.serviceId===b.serviceId&&a.title===b.title&&a.description===b.description&&a.createdAt===b.createdAt;}
async function recover(token:string,artistId:string,key:string,command:ServiceCommand,signal?:AbortSignal,ack?:ServiceRequest):Promise<ServiceRecovery>{
  const value=record(await apiJson(root+"/recovery",token,{method:"POST",body:JSON.stringify(command),signal}));
  if(value?.status==="unresolved"&&Object.keys(value).length===1&&!ack&&!signal?.aborted)return {status:"unresolved"};
  assert(value?.status==="found"&&Object.keys(value).length===2&&!signal?.aborted,"نتیجه درخواست تأیید نشد؛ اطلاعات بازیابی محفوظ است.");
  const found=parseServiceRequest(value.request);
  assert(matches(found,command)&&(!ack||(sameImmutable(found,ack)&&found.version>=ack.version)));
  const fresh=await readServiceRequest(token,artistId,found.id,signal);
  assert(sameImmutable(fresh,found)&&fresh.version>=found.version&&!signal?.aborted);
  await SecureStore.deleteItemAsync(key);
  return {status:"found",request:fresh};
}
export async function recoverServiceRequest(token:string,artistId:string,expected:ServiceCommand,signal?:AbortSignal){
  return locked(token,artistId,signal,async key=>recover(token,artistId,key,await exactPending(key,expected),signal));
}
// Explicitly invoked only. No new key, changed payload, or automatic replay.
export async function dispatchServiceRequest(token:string,artistId:string,expected:ServiceCommand,signal?:AbortSignal){
  return locked(token,artistId,signal,async key=>{
    const command=await exactPending(key,expected);
    const result=await recover(token,artistId,key,command,signal);
    if(result.status==="found")return result;
    assert(!signal?.aborted);
    const ack=parseServiceRequest(await apiJson(root,token,{method:"POST",body:JSON.stringify(command)}));
    assert(matches(ack,command));
    return recover(token,artistId,key,command,signal,ack);
  });
}
