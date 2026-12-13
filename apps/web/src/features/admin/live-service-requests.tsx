"use client";

import {useCallback,useEffect,useState} from "react";
import styles from "./live-service-requests.module.css";

type RequestRow={id:string;serviceId:string|null;artistUserId:string;title:string;description:string;status:string;version:number;createdAt:string;assignmentStatus:string|null};
type RequestInfo=Omit<RequestRow,"assignmentStatus">&{internalNote:string|null};
type RequestPage={items:RequestRow[];page:number;pageSize:number;hasMore:boolean};
type RequestEvent={id:string;version:number;action:string;assignmentId:string|null;actorUserId:string;requestTraceId:string;createdAt:string};
type ExecutionEvent={id:string;version:number;fromStatus:string|null;toStatus:string;summary:string;actorUserId:string;requestTraceId:string;fileIds:string[];createdAt:string};
type Deliverable={id:string;label:string;contentType:string;byteLength:number;uploadedExecutionVersion:number;createdAt:string};
type ExecutionTrace={status:string;version:number;scheduledStart:string|null;scheduledEnd:string|null;scheduleSummary:string|null;progressSummary:string|null;submissionSummary:string|null;reviewSummary:string|null;updatedAt:string;history:ExecutionEvent[];files:Deliverable[]};
type AssignmentTrace={id:string;assignedVersion:number;partnerOrganizationId:string;partnerUserId:string;status:string;responseSummary:string|null;assignedAt:string;respondedAt:string|null;execution:ExecutionTrace|null};
type SupportEvent={version:number;action:string;amountToman:string;actorUserId:string;createdAt:string};
type SupportTrace={id:string;amountToman:string;status:string;version:number;currentServiceRequestId:string|null;createdAt:string;program:{id:string;title:string;source:string;organizationId:string|null};relationship:{id:string;artistUserId:string};history:SupportEvent[]};
type Trace={request:{id:string;serviceId:string|null;artistUserId:string;createdByUserId:string;title:string;description:string;internalNote:string|null;status:string;version:number;createdAt:string;history:RequestEvent[]};assignments:AssignmentTrace[];support:SupportTrace[]};
type LoadState="loading"|"ready"|"empty"|"unauthorized"|"missing"|"error";

function record(v:unknown):v is Record<string,unknown>{return !!v&&typeof v==="object"&&!Array.isArray(v);}
function string(v:unknown):v is string{return typeof v==="string";}
function nullableString(v:unknown):v is string|null{return v===null||typeof v==="string";}
function integer(v:unknown):v is number{return typeof v==="number"&&Number.isSafeInteger(v)&&v>=0;}
function iso(v:unknown):v is string{return typeof v==="string"&&Number.isFinite(new Date(v).getTime())&&new Date(v).toISOString()===v;}
function parseRequestRow(v:unknown):RequestRow|null{
 if(!record(v)||!string(v.id)||!nullableString(v.serviceId)||!string(v.artistUserId)||!string(v.title)||!string(v.description)||!string(v.status)||!integer(v.version)||!iso(v.createdAt))return null;
 let assignmentStatus:string|null=null;
 if(v.assignment!==null){if(!record(v.assignment)||!string(v.assignment.status))return null;assignmentStatus=v.assignment.status;}
 return {id:v.id,serviceId:v.serviceId,artistUserId:v.artistUserId,title:v.title,description:v.description,status:v.status,version:v.version,createdAt:v.createdAt,assignmentStatus};
}
function parsePage(v:unknown):RequestPage|null{
 if(!record(v)||!Array.isArray(v.items)||!integer(v.page)||v.page<1||!integer(v.pageSize)||v.pageSize<1||typeof v.hasMore!=="boolean")return null;
 const items=v.items.map(parseRequestRow);if(items.some(x=>x===null))return null;
 return {items:items as RequestRow[],page:v.page,pageSize:v.pageSize,hasMore:v.hasMore};
}
function parseTrace(v:unknown):Trace|null{
 if(!record(v)||!record(v.request))return null;
 const r=v.request;
 const requestRows=r.history,assignmentRows=v.assignments,supportRows=v.support;
 if(!Array.isArray(requestRows)||!Array.isArray(assignmentRows)||!Array.isArray(supportRows))return null;
 if(!string(r.id)||!nullableString(r.serviceId)||!string(r.artistUserId)||!string(r.createdByUserId)||!string(r.title)||!string(r.description)||!nullableString(r.internalNote)||!string(r.status)||!integer(r.version)||!iso(r.createdAt))return null;
 const requestHistory:RequestEvent[]=[];
 for(const raw of requestRows){
  if(!record(raw)||!string(raw.id)||!integer(raw.version)||!string(raw.action)||!nullableString(raw.assignmentId)||!string(raw.actorUserId)||!string(raw.requestTraceId)||!iso(raw.createdAt))return null;
  requestHistory.push({id:raw.id,version:raw.version,action:raw.action,assignmentId:raw.assignmentId,actorUserId:raw.actorUserId,requestTraceId:raw.requestTraceId,createdAt:raw.createdAt});
 }
 const assignments:AssignmentTrace[]=[];
 for(const raw of assignmentRows){
  if(!record(raw)||!string(raw.id)||!integer(raw.assignedVersion)||!string(raw.partnerOrganizationId)||!string(raw.partnerUserId)||!string(raw.status)||!nullableString(raw.responseSummary)||!iso(raw.assignedAt)||!nullableString(raw.respondedAt)||(raw.respondedAt!==null&&!iso(raw.respondedAt)))return null;
  let execution:ExecutionTrace|null=null;
  if(raw.execution!==null){
   const e=raw.execution;
   if(!record(e)||!string(e.status)||!integer(e.version)||!nullableString(e.scheduledStart)||!nullableString(e.scheduledEnd)||!nullableString(e.scheduleSummary)||!nullableString(e.progressSummary)||!nullableString(e.submissionSummary)||!nullableString(e.reviewSummary)||!iso(e.updatedAt)||!Array.isArray(e.history)||!Array.isArray(e.files))return null;
   const history:ExecutionEvent[]=[];
   for(const event of e.history){
    if(!record(event)||!string(event.id)||!integer(event.version)||!nullableString(event.fromStatus)||!string(event.toStatus)||!string(event.summary)||!string(event.actorUserId)||!string(event.requestTraceId)||!Array.isArray(event.fileIds)||event.fileIds.some(x=>!string(x))||!iso(event.createdAt))return null;
    history.push({id:event.id,version:event.version,fromStatus:event.fromStatus,toStatus:event.toStatus,summary:event.summary,actorUserId:event.actorUserId,requestTraceId:event.requestTraceId,fileIds:event.fileIds as string[],createdAt:event.createdAt});
   }
   const files:Deliverable[]=[];
   for(const file of e.files){
    if(!record(file)||!string(file.id)||!string(file.label)||!string(file.contentType)||!integer(file.byteLength)||!integer(file.uploadedExecutionVersion)||!iso(file.createdAt))return null;
    files.push({id:file.id,label:file.label,contentType:file.contentType,byteLength:file.byteLength,uploadedExecutionVersion:file.uploadedExecutionVersion,createdAt:file.createdAt});
   }
   for(const key of ["scheduledStart","scheduledEnd"] as const)if(e[key]!==null&&!iso(e[key]))return null;
   execution={status:e.status,version:e.version,scheduledStart:e.scheduledStart as string|null,scheduledEnd:e.scheduledEnd as string|null,scheduleSummary:e.scheduleSummary,progressSummary:e.progressSummary,submissionSummary:e.submissionSummary,reviewSummary:e.reviewSummary,updatedAt:e.updatedAt,history,files};
  }
  if(raw.respondedAt!==null&&!iso(raw.respondedAt))return null;
  assignments.push({id:raw.id,assignedVersion:raw.assignedVersion,partnerOrganizationId:raw.partnerOrganizationId,partnerUserId:raw.partnerUserId,status:raw.status,responseSummary:raw.responseSummary,assignedAt:raw.assignedAt,respondedAt:raw.respondedAt,execution});
 }
 const support:SupportTrace[]=[];
 for(const raw of supportRows){
  if(!record(raw)||!string(raw.id)||!string(raw.amountToman)||!string(raw.status)||!integer(raw.version)||!nullableString(raw.currentServiceRequestId)||!iso(raw.createdAt)||!record(raw.program)||!string(raw.program.id)||!string(raw.program.title)||!string(raw.program.source)||!nullableString(raw.program.organizationId)||!record(raw.relationship)||!string(raw.relationship.id)||!string(raw.relationship.artistUserId)||!Array.isArray(raw.history))return null;
  const history:SupportEvent[]=[];
  for(const event of raw.history){
   if(!record(event)||!integer(event.version)||!string(event.action)||!string(event.amountToman)||!string(event.actorUserId)||!iso(event.createdAt))return null;
   history.push({version:event.version,action:event.action,amountToman:event.amountToman,actorUserId:event.actorUserId,createdAt:event.createdAt});
  }
  support.push({id:raw.id,amountToman:raw.amountToman,status:raw.status,version:raw.version,currentServiceRequestId:raw.currentServiceRequestId,createdAt:raw.createdAt,program:{id:raw.program.id,title:raw.program.title,source:raw.program.source,organizationId:raw.program.organizationId},relationship:{id:raw.relationship.id,artistUserId:raw.relationship.artistUserId},history});
 }
 return {request:{id:r.id,serviceId:r.serviceId,artistUserId:r.artistUserId,createdByUserId:r.createdByUserId,title:r.title,description:r.description,internalNote:r.internalNote,status:r.status,version:r.version,createdAt:r.createdAt,history:requestHistory},assignments,support};
}
const faDate=(v:string)=>new Intl.DateTimeFormat("fa-IR-u-ca-persian",{dateStyle:"medium",timeStyle:"short"}).format(new Date(v));
const faNumber=(v:number|string)=>{try{return new Intl.NumberFormat("fa-IR").format(typeof v==="string"?BigInt(v):v);}catch{return "—";}};
const requestStatus=(v:string)=>(({awaiting_assignment:"در انتظار تخصیص",assigned:"تخصیص‌یافته",accepted:"پذیرفته‌شده",declined:"ردشده",scheduled:"زمان‌بندی‌شده",in_progress:"در حال انجام",submitted:"ارسال‌شده برای بررسی",changes_requested:"نیازمند اصلاح",completed:"تکمیل‌شده",cancelled:"لغوشده",canceled:"لغوشده"} as Record<string,string>)[v]??"وضعیت دیگر");
const actionLabel=(v:string)=>(({created:"ثبت درخواست",assigned:"انتساب به شریک",accepted:"پذیرش شریک",declined:"رد درخواست",scheduled:"زمان‌بندی",started:"شروع خدمت",progress_updated:"گزارش پیشرفت",submitted:"ارسال نتیجه",changes_requested:"درخواست اصلاح",completed:"تأیید تکمیل",reserved:"رزرو اعتبار",released:"آزادسازی اعتبار",consumed:"مصرف اعتبار",reversed:"برگشت اعتبار"} as Record<string,string>)[v]??"رویداد عملیاتی");
const sourceLabel=(v:string)=>v==="supporting_organization"?"سازمان حامی":v==="negarin_csr"?"حمایت نگارین":"منبع دیگر";
const creditStatus=(v:string)=>(({available:"قابل استفاده",reserved:"رزروشده",consumed:"مصرف‌شده"} as Record<string,string>)[v]??"وضعیت دیگر");

export function AdminServiceRequestsLive({id=""}:{id?:string}){
 const [items,setItems]=useState<RequestRow[]>([]);
 const [requestInfo,setRequestInfo]=useState<RequestInfo|null>(null);
 const [trace,setTrace]=useState<Trace|null>(null);
 const [page,setPage]=useState(1);
 const [hasMore,setHasMore]=useState(false);
 const [state,setState]=useState<LoadState>("loading");
 const [reload,setReload]=useState(0);
 const [search,setSearch]=useState("");
 const [statusFilter,setStatusFilter]=useState("");
 const load=useCallback(async()=>{
  setState("loading");
  try{
   if(!id){
    const response=await fetch("/api/admin/service-requests?page="+page+"&pageSize=20",{cache:"no-store"});
    if(response.status===401||response.status===403){setState("unauthorized");return;}
    if(!response.ok){setState(response.status===404?"missing":"error");return;}
    const parsed=parsePage(await response.json());if(!parsed){setState("error");return;}
    setItems(parsed.items);setHasMore(parsed.hasMore);setState(parsed.items.length?"ready":"empty");return;
   }
   const detailsTrace=await fetch("/api/admin/service-requests/"+id+"/trace",{cache:"no-store"});
   if(detailsTrace.status===401||detailsTrace.status===403){setState("unauthorized");return;}
   if(detailsTrace.status===404){setState("missing");return;}
   if(!detailsTrace.ok){setState("error");return;}
   const parsed=parseTrace(await detailsTrace.json());
   if(!parsed){setState("error");return;}
   const r=parsed.request;
   setRequestInfo({id:r.id,serviceId:r.serviceId,artistUserId:r.artistUserId,title:r.title,description:r.description,status:r.status,version:r.version,createdAt:r.createdAt,internalNote:r.internalNote});
   setTrace(parsed);setState("ready");
  }catch{setState("error");}
 },[id,page,reload]);
 useEffect(()=>{void load();},[load]);
 const filtered=items.filter(item=>(!statusFilter||item.status===statusFilter)&&(!search||[item.title,item.id,item.artistUserId,item.serviceId??""].some(value=>value.toLocaleLowerCase().includes(search.toLocaleLowerCase()))));
 return <main className={styles.page} dir="rtl" lang="fa-IR">
  <header className={styles.header}><div><p className={styles.eyebrow}>خانه نگارین / مدیر / خدمات</p><h1>{id?"جزئیات و ردگیری درخواست خدمت":"صف درخواست‌های خدمت"}</h1><p className={styles.description}>وضعیت درخواست، انتساب، اجرای خدمت، مستندات و اعتبارهای مرتبط از سوابق ثبت‌شده نمایش داده می‌شود.</p></div><nav className={styles.nav}><a href="/admin/service-requests">درخواست‌های خدمت</a><a href="/admin/support-allocations">اعتبارهای حمایتی</a><a href="/admin/support-referrals">ارجاع‌های حمایتی</a></nav></header>
  {state==="loading"&&<p className={styles.notice} role="status">در حال دریافت اطلاعات…</p>}
  {state==="unauthorized"&&<p className={styles.notice} role="alert">نشست معتبر با دسترسی حوزهٔ خدمات لازم است.</p>}
  {state==="missing"&&<p className={styles.notice} role="alert">درخواست خدمت پیدا نشد یا دسترسی لازم وجود ندارد.</p>}
  {state==="error"&&<section className={styles.notice} role="alert"><p>دریافت اطلاعات ناموفق بود.</p><button onClick={()=>setReload(n=>n+1)}>تلاش دوباره</button></section>}
  {state==="empty"&&<p className={styles.notice}>درخواستی برای نمایش وجود ندارد.</p>}
  {!id&&state==="ready"&&<section className={styles.panel}>
   <div className={styles.toolbar}><label>جستجو<input value={search} onChange={event=>setSearch(event.target.value)} placeholder="عنوان، شناسهٔ درخواست یا هنرمند" /></label><label>وضعیت<select value={statusFilter} onChange={event=>setStatusFilter(event.target.value)}><option value="">همهٔ وضعیت‌ها</option><option value="awaiting_assignment">در انتظار تخصیص</option><option value="assigned">تخصیص‌یافته</option><option value="accepted">پذیرفته‌شده</option><option value="declined">ردشده</option><option value="scheduled">زمان‌بندی‌شده</option><option value="in_progress">در حال انجام</option><option value="submitted">ارسال‌شده برای بررسی</option><option value="changes_requested">نیازمند اصلاح</option><option value="completed">تکمیل‌شده</option></select></label><span>در این صفحه: {faNumber(filtered.length)} مورد</span></div>
   {filtered.length===0?<p className={styles.notice}>در این صفحه موردی با این جستجو و فیلتر نیست.</p>:<div className={styles.tableWrap}><table><thead><tr><th>عنوان درخواست</th><th>شناسه خدمت</th><th>شناسه هنرمند</th><th>وضعیت درخواست</th><th>وضعیت انتساب</th><th>ثبت‌شده در</th><th>جزئیات</th></tr></thead><tbody>{filtered.map(item=><tr key={item.id}><td>{item.title}<small>{item.id}</small></td><td dir="ltr">{item.serviceId??"—"}</td><td dir="ltr">{item.artistUserId}</td><td>{requestStatus(item.status)}</td><td>{item.assignmentStatus?requestStatus(item.assignmentStatus):"بدون انتساب"}</td><td>{faDate(item.createdAt)}</td><td><a href={"/admin/service-requests?id="+item.id}>مشاهدهٔ ردگیری</a></td></tr>)}</tbody></table></div>}
   <div className={styles.pagination}><button disabled={page<=1} onClick={()=>setPage(n=>Math.max(1,n-1))}>قبلی</button><span>صفحهٔ {faNumber(page)}</span><button disabled={!hasMore} onClick={()=>setPage(n=>n+1)}>بعدی</button></div>
  </section>}
  {id&&requestInfo&&trace&&state==="ready"&&<div className={styles.content}>
   <section className={styles.panel}><h2>{requestInfo.title} · {requestStatus(requestInfo.status)}</h2><dl className={styles.details}><div><dt>شناسه درخواست</dt><dd dir="ltr">{requestInfo.id}</dd></div><div><dt>نسخه فعلی</dt><dd>{faNumber(requestInfo.version)}</dd></div><div><dt>شناسه خدمت</dt><dd dir="ltr">{requestInfo.serviceId??"—"}</dd></div><div><dt>شناسه هنرمند</dt><dd dir="ltr">{requestInfo.artistUserId}</dd></div><div><dt>ثبت‌کننده</dt><dd dir="ltr">{trace.request.createdByUserId}</dd></div><div><dt>زمان ثبت</dt><dd>{faDate(requestInfo.createdAt)}</dd></div></dl><h3>شرح درخواست</h3><p className={styles.description}>{requestInfo.description}</p>{requestInfo.internalNote&&<><h3>یادداشت داخلی</h3><p className={styles.internalNote}>{requestInfo.internalNote}</p></>}</section>
   <section className={styles.panel}><h2>تاریخچه درخواست</h2>{trace.request.history.length===0?<p className={styles.description}>رویدادی ثبت نشده است.</p>:<div className={styles.tableWrap}><table><thead><tr><th>نسخه</th><th>رویداد</th><th>انتساب</th><th>مسئول</th><th>شناسه پیگیری</th><th>زمان</th></tr></thead><tbody>{trace.request.history.map(event=><tr key={event.id}><td>{faNumber(event.version)}</td><td>{actionLabel(event.action)}</td><td dir="ltr">{event.assignmentId??"—"}</td><td dir="ltr">{event.actorUserId}</td><td dir="ltr">{event.requestTraceId}</td><td>{faDate(event.createdAt)}</td></tr>)}</tbody></table></div>}</section>
   <section className={styles.panel}><h2>انتساب‌ها و اجرای خدمت</h2>{trace.assignments.length===0?<p className={styles.description}>هنوز شریکی به این درخواست منتسب نشده است.</p>:trace.assignments.map(a=><article className={styles.card} key={a.id}><h3>انتساب {faNumber(a.assignedVersion)} · {requestStatus(a.status)}</h3><dl className={styles.details}><div><dt>شناسه سازمان شریک</dt><dd dir="ltr">{a.partnerOrganizationId}</dd></div><div><dt>شناسه کاربر شریک</dt><dd dir="ltr">{a.partnerUserId}</dd></div><div><dt>زمان انتساب</dt><dd>{faDate(a.assignedAt)}</dd></div><div><dt>زمان پاسخ</dt><dd>{a.respondedAt?faDate(a.respondedAt):"بدون پاسخ"}</dd></div></dl>{a.responseSummary&&<p className={styles.description}>{a.responseSummary}</p>}
    {a.execution&&<div className={styles.execution}><h4>اجرای خدمت · {requestStatus(a.execution.status)}</h4><p>نسخهٔ اجرا: {faNumber(a.execution.version)} · آخرین تغییر: {faDate(a.execution.updatedAt)}</p>{a.execution.scheduledStart&&<p>زمان پیشنهادی: {faDate(a.execution.scheduledStart)} تا {a.execution.scheduledEnd?faDate(a.execution.scheduledEnd):"—"}</p>}{a.execution.scheduleSummary&&<p>{a.execution.scheduleSummary}</p>}{a.execution.progressSummary&&<p>پیشرفت: {a.execution.progressSummary}</p>}{a.execution.submissionSummary&&<p>گزارش پایانی: {a.execution.submissionSummary}</p>}{a.execution.reviewSummary&&<p>نظر بازبینی: {a.execution.reviewSummary}</p>}
     {a.execution.files.length>0&&<div><h5>مستندات خصوصی ثبت‌شده</h5><ul>{a.execution.files.map(file=><li key={file.id}>{file.label} · {file.contentType} · {faNumber(file.byteLength)} بایت · نسخهٔ اجرا {faNumber(file.uploadedExecutionVersion)} · {faDate(file.createdAt)}</li>)}</ul><p className={styles.description}>این صفحه فقط فرادادهٔ فایل را نشان می‌دهد و لینک دانلود صادر نمی‌کند.</p></div>}
     {a.execution.history.length>0&&<div className={styles.tableWrap}><table><thead><tr><th>نسخه اجرا</th><th>از وضعیت</th><th>به وضعیت</th><th>گزارش</th><th>مسئول</th><th>زمان</th></tr></thead><tbody>{a.execution.history.map(event=><tr key={event.id}><td>{faNumber(event.version)}</td><td>{event.fromStatus?requestStatus(event.fromStatus):"—"}</td><td>{requestStatus(event.toStatus)}</td><td>{event.summary}</td><td dir="ltr">{event.actorUserId}</td><td>{faDate(event.createdAt)}</td></tr>)}</tbody></table></div>}
    </div>}
   </article>)}</section>
   <section className={styles.panel}><h2>اعتبارهای حمایتی مرتبط</h2>{trace.support.length===0?<p className={styles.description}>اعتبار حمایتی مرتبطی ثبت نشده است.</p>:<div className={styles.tableWrap}><table><thead><tr><th>برنامه</th><th>شناسه اعتبار</th><th>مبلغ</th><th>وضعیت</th><th>تاریخچهٔ رویدادهای همین درخواست</th></tr></thead><tbody>{trace.support.map(a=><tr key={a.id}><td>{a.program.title}<small>{sourceLabel(a.program.source)}</small></td><td><a href={"/admin/support-allocations?id="+a.id} dir="ltr">{a.id}</a></td><td>{faNumber(a.amountToman)} تومان</td><td>{creditStatus(a.status)}</td><td>{a.history.map(event=><div key={event.version}>{faNumber(event.version)} · {actionLabel(event.action)} · {faNumber(event.amountToman)} تومان · {faDate(event.createdAt)}</div>)}</td></tr>)}</tbody></table></div>}</section>
   <a href="/admin/service-requests">بازگشت به فهرست</a>
  </div>}
 </main>;
}
