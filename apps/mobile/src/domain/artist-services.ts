import { apiJson } from "../api/client";
import { parseIdentityContext } from "../auth/identity";
import { isUuid } from "../customer/commerce-types";

export const servicePageSize = 20;
export const requestLabels = {awaiting_assignment:"در انتظار تخصیص نگارین", assigned:"تخصیص‌یافته", accepted:"پذیرفته‌شده توسط همکار"} as const;
export const executionLabels = {accepted:"پذیرفته‌شده", scheduled:"زمان‌بندی پیشنهادی", in_progress:"در حال انجام", submitted:"تحویل‌شده برای بررسی", changes_requested:"نیاز به اصلاح", completed:"تکمیل با تأیید نگارین"} as const;
const actionLabels = {created:"ایجاد درخواست", assigned:"تخصیص", accepted:"پذیرش", declined:"عدم پذیرش"} as const;
export type RequestStatus = keyof typeof requestLabels;
export type ExecutionStatus = keyof typeof executionLabels;
export type RequestAction = keyof typeof actionLabels;
export { actionLabels };
export type CatalogItem = {id:string;title:string;description:string};
export type Page<T> = {page:number;pageSize:number;hasMore:boolean;items:T[]};
export type RequestEvent = {version:number;action:RequestAction;createdAt:string};
export type ExecutionEvent = {fileIds:string[];version:number;fromStatus:ExecutionStatus|null;toStatus:ExecutionStatus;summary:string;createdAt:string};
export type Deliverable = {id:string;label:string;contentType:"image/webp"|"text/plain; charset=utf-8";byteLength:number;sha256:string;uploadedExecutionVersion:number;createdAt:string};
export type Execution = {status:ExecutionStatus;version:number;scheduledStart:string|null;scheduledEnd:string|null;scheduleSource:"partner_proposal"|null;scheduleSummary:string|null;progressSummary:string|null;submissionSummary:string|null;submissionKind:"report_with_files"|"text_report"|null;progressSource:"partner_report"|null;reviewSummary:string|null;completionSource:"staff_review"|null;updatedAt:string;submittedFileIds:string[];files:Deliverable[];history:ExecutionEvent[]};
export type ServiceRequest = {id:string;serviceId:string|null;title:string;description:string;status:RequestStatus;version:number;createdAt:string;assignment:{id:string;status:"assigned"|"accepted";responseSummary:string|null;execution:Execution|null}|null;history:RequestEvent[]};
function record(v:unknown,keys:readonly string[]):Record<string,unknown> {
  if(!v||typeof v!=="object"||Array.isArray(v)||Object.keys(v).length!==keys.length||keys.some(k=>!Object.prototype.hasOwnProperty.call(v,k))) throw new Error("پاسخ خدمات معتبر نیست.");
  return v as Record<string,unknown>;
}
function requireValue(ok:unknown): asserts ok {if(!ok)throw new Error("پاسخ خدمات معتبر نیست.");}
function text(v:unknown,max:number):string {requireValue(typeof v==="string"&&v.length>0&&v.length<=max&&v===v.trim()&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(v));return v;}
function nullableText(v:unknown,max:number):string|null{return v===null?null:text(v,max);}
function uuid(v:unknown):string{requireValue(isUuid(v));return v;}
function version(v:unknown):number {requireValue(typeof v==="number"&&Number.isInteger(v)&&v>=0&&v<=2147483647);return v;}
function date(v:unknown):string{requireValue(typeof v==="string");const d=new Date(v);requireValue(Number.isFinite(d.getTime())&&d.toISOString()===v);return v;}
function nullableDate(v:unknown):string|null{return v===null?null:date(v);}
function choice<T extends string>(v:unknown,allowed:readonly T[]):T{requireValue(typeof v==="string"&&allowed.includes(v as T));return v as T;}
function list<T>(v:unknown,parse:(item:unknown)=>T):T[]{requireValue(Array.isArray(v));return v.map(parse);}
function distinct(ids:string[]){requireValue(new Set(ids.map(id=>id.toLowerCase())).size===ids.length);return ids;}
const execStates=Object.keys(executionLabels) as ExecutionStatus[];
const requestStates=Object.keys(requestLabels) as RequestStatus[];
const actions=Object.keys(actionLabels) as RequestAction[];
export function parseCatalogItem(v:unknown):CatalogItem {const x=record(v,["id","title","description"]);return {id:uuid(x.id),title:text(x.title,200),description:text(x.description,2000)};}
function file(v:unknown):Deliverable {
  const x=record(v,["id","label","contentType","byteLength","sha256","uploadedExecutionVersion","createdAt"]);
  const contentType=choice(x.contentType,["image/webp","text/plain; charset=utf-8"] as const),byteLength=version(x.byteLength);
  requireValue(byteLength>0&&typeof x.sha256==="string"&&/^[a-f0-9]{64}$/.test(x.sha256));
  return {id:uuid(x.id),label:text(x.label,200),contentType,byteLength,sha256:x.sha256,uploadedExecutionVersion:version(x.uploadedExecutionVersion),createdAt:date(x.createdAt)};
}
function executionEvent(v:unknown):ExecutionEvent{
  const x=record(v,["fileIds","version","fromStatus","toStatus","summary","createdAt"]);
  return {fileIds:distinct(list(x.fileIds,uuid)),version:version(x.version),fromStatus:x.fromStatus===null?null:choice(x.fromStatus,execStates),toStatus:choice(x.toStatus,execStates),summary:text(x.summary,4000),createdAt:date(x.createdAt)};
}
function execution(v:unknown):Execution{
  const x=record(v,["status","version","scheduledStart","scheduledEnd","scheduleSource","scheduleSummary","progressSummary","submissionSummary","submissionKind","progressSource","reviewSummary","completionSource","updatedAt","submittedFileIds","files","history"]);
  const status=choice(x.status,execStates),rev=version(x.version),scheduledStart=nullableDate(x.scheduledStart),scheduledEnd=nullableDate(x.scheduledEnd);
  requireValue((scheduledStart===null&&scheduledEnd===null)||(scheduledStart!==null&&scheduledEnd!==null&&scheduledEnd>scheduledStart));
  const scheduleSummary=nullableText(x.scheduleSummary,4000),progressSummary=nullableText(x.progressSummary,4000),submissionSummary=nullableText(x.submissionSummary,4000);
  const submittedFileIds=distinct(list(x.submittedFileIds,uuid)),files=list(x.files,file),history=list(x.history,executionEvent);
  const ids=new Set(distinct(files.map(f=>f.id)));
  requireValue(files.length<=100&&submittedFileIds.length<=8&&submittedFileIds.every(id=>ids.has(id))&&files.every(f=>f.uploadedExecutionVersion<=rev));
  requireValue(history.length>0&&history[0]?.version===0&&history[0]?.fromStatus===null&&history[0]?.toStatus==="accepted"&&history.at(-1)?.toStatus===status);
  requireValue(history.every((e,i)=>e.version<=rev&&(!i||(e.version>history[i-1]!.version&&e.fromStatus===history[i-1]!.toStatus))&&e.fileIds.every(id=>ids.has(id))));
  requireValue(files.every(f=>history.some(e=>e.toStatus==="submitted"&&e.fileIds.includes(f.id))));
  // Artist history omits draft file uploads, so execution revisions may have gaps.
  requireValue(x.scheduleSource===(scheduledStart?"partner_proposal":null)&&x.progressSource===(progressSummary?"partner_report":null)&&x.completionSource===(status==="completed"?"staff_review":null)&&x.submissionKind===(submissionSummary?(submittedFileIds.length?"report_with_files":"text_report"):null));
  return {status,version:rev,scheduledStart,scheduledEnd,scheduleSource:scheduledStart?"partner_proposal":null,scheduleSummary,progressSummary,submissionSummary,submissionKind:submissionSummary?(submittedFileIds.length?"report_with_files":"text_report"):null,progressSource:progressSummary?"partner_report":null,reviewSummary:nullableText(x.reviewSummary,4000),completionSource:status==="completed"?"staff_review":null,updatedAt:date(x.updatedAt),submittedFileIds,files,history};
}
export function parseServiceRequest(v:unknown):ServiceRequest{
  const x=record(v,["id","serviceId","title","description","status","version","createdAt","assignment","history"]);
  const status=choice(x.status,requestStates),rev=version(x.version);
  const history=list(x.history,v=>{const e=record(v,["version","action","createdAt"]);return {version:version(e.version),action:choice(e.action,actions),createdAt:date(e.createdAt)};});
  requireValue(history.length===rev+1&&history.every((e,i)=>e.version===i)&&history[0]?.action==="created");
  const last=history.at(-1)?.action;
  requireValue(status==="awaiting_assignment"?(last==="created"||last==="declined"):last===status);
  let assignment:ServiceRequest["assignment"]=null;
  if(status==="awaiting_assignment"){requireValue(x.assignment===null);}
  else {const a=record(x.assignment,["id","status","responseSummary","execution"]);requireValue(a.status===status);
    const responseSummary=nullableText(a.responseSummary,2000);
    requireValue(status==="assigned"?a.execution===null&&responseSummary===null:a.execution!==null);
    assignment={id:uuid(a.id),status,responseSummary,execution:a.execution===null?null:execution(a.execution)};
  }
  return {id:uuid(x.id),serviceId:x.serviceId===null?null:uuid(x.serviceId),title:text(x.title,200),description:text(x.description,2000),status,version:rev,createdAt:date(x.createdAt),assignment,history};
}
export function parseServicePage<T extends {id:string}>(v:unknown,page:number,parse:(item:unknown)=>T):Page<T>{
  const x=record(v,["page","pageSize","hasMore","items"]);requireValue(Number.isInteger(page)&&page>=1&&page<=1000&&x.page===page&&x.pageSize===servicePageSize&&typeof x.hasMore==="boolean");
  const items=list(x.items,parse);distinct(items.map(item=>item.id));requireValue(items.length<=servicePageSize&&(!x.hasMore||items.length===servicePageSize));
  return {page,pageSize:servicePageSize,hasMore:x.hasMore,items};
}
async function owner(token:string,artistId:string,signal?:AbortSignal){
  requireValue(isUuid(artistId)&&!signal?.aborted);
  const c=parseIdentityContext(await apiJson("/api/v1/identity/context",token,{signal}));requireValue(c.userId===artistId&&c.activeRole==="artist"&&!signal?.aborted);
}
const root="/api/v1/artist";
export async function readServicePage(token:string,artistId:string,kind:"catalog"|"requests",page:number,signal?:AbortSignal){
  requireValue(Number.isInteger(page)&&page>=1&&page<=1000);await owner(token,artistId,signal);
  const result=await apiJson(root+(kind==="catalog"?"/service-catalog":"/service-requests")+"?page="+page+"&pageSize="+servicePageSize,token,{signal});requireValue(!signal?.aborted);
  return kind==="catalog"?{kind, data:parseServicePage(result,page,parseCatalogItem)}:{kind,data:parseServicePage(result,page,parseServiceRequest)};
}
export async function readServiceRequest(token:string,artistId:string,id:string,signal?:AbortSignal){
  requireValue(isUuid(id));await owner(token,artistId,signal);const result=parseServiceRequest(await apiJson(root+"/service-requests/"+id,token,{signal}));requireValue(result.id===id&&!signal?.aborted);return result;
}

export type DeliverableLease = {file:Deliverable;url:string;expiresAt:number};
function sameFile(a:Deliverable,b:Deliverable):boolean{
  return a.id===b.id&&a.label===b.label&&a.contentType===b.contentType&&a.byteLength===b.byteLength&&a.sha256===b.sha256&&a.uploadedExecutionVersion===b.uploadedExecutionVersion&&a.createdAt===b.createdAt;
}
export function parseDeliverableLease(value:unknown,expected:Deliverable,started:number,allowHttp=false):DeliverableLease{
  const x=record(value,["id","label","contentType","byteLength","sha256","uploadedExecutionVersion","createdAt","url","expiresInSeconds"]);
  const {url,expiresInSeconds,...metadata}=x;
  const parsed=file(metadata);
  requireValue(sameFile(parsed,expected)&&expiresInSeconds===300&&Number.isFinite(started)&&
    parsed.byteLength<=(parsed.contentType==="image/webp"?5*1024*1024:1024*1024)&&
    typeof url==="string"&&url===url.trim()&&!/[\u0000-\u0020\u007f]/u.test(url));
  const parsedUrl=new URL(url);
  requireValue(parsedUrl.hostname&&!parsedUrl.username&&!parsedUrl.password&&!parsedUrl.hash&&
    (parsedUrl.protocol==="https:"||(allowHttp&&parsedUrl.protocol==="http:")));
  return {file:parsed,url,expiresAt:started+300000};
}
export async function readDeliverableLease(token:string,artistId:string,requestId:string,assignmentId:string,expected:Deliverable,allowHttp=false,signal?:AbortSignal):Promise<DeliverableLease>{
  requireValue(isUuid(assignmentId)&&isUuid(expected.id));
  const current=await readServiceRequest(token,artistId,requestId,signal);
  const a=current.assignment;
  requireValue(a?.id===assignmentId&&a.execution&&a.execution.files.some(f=>sameFile(f,expected))&&
    a.execution.history.some(e=>e.toStatus==="submitted"&&e.fileIds.includes(expected.id))&&!signal?.aborted);
  const started=Date.now();
  const lease=parseDeliverableLease(await apiJson(root+"/service-assignments/"+assignmentId+"/files/"+expected.id,token,{signal}),expected,started,allowHttp);
  requireValue(!signal?.aborted&&Date.now()<lease.expiresAt);
  return lease;
}
