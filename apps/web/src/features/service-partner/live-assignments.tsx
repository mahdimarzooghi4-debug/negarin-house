"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import styles from "./live-assignments.module.css";

type Status="assigned"|"accepted"|"declined"|"scheduled"|"in_progress"|"submitted"|"changes_requested"|"completed";
type Execution={status:Status;version:number;scheduledStart:string|null;scheduledEnd:string|null;scheduleSummary:string|null;progressSummary:string|null;submissionSummary:string|null;reviewSummary:string|null;updatedAt:string;files:UploadedFile[]};
type Assignment={id:string;requestId:string;serviceId:string|null;title:string;description:string;commandVersion:number;status:Status;responseSummary:string|null;assignedAt:string;execution:Execution|null};
type Page={page:number;pageSize:number;hasMore:boolean;items:Assignment[]};
type UploadedFile={id:string;label:string;contentType:string;byteLength:number;sha256:string;uploadedExecutionVersion:number;createdAt:string};
type Mode="list"|"detail"|"execution";
type LoadState="loading"|"ready"|"empty"|"unauthorized"|"missing"|"error";

function record(v:unknown):v is Record<string,unknown>{return !!v&&typeof v==="object"&&!Array.isArray(v);}
function status(v:unknown):v is Status{return typeof v==="string"&&["assigned","accepted","declined","scheduled","in_progress","submitted","changes_requested","completed"].includes(v);}
function parseAssignment(v:unknown):Assignment|null{
  if(!record(v)||typeof v.id!=="string"||typeof v.requestId!=="string"||typeof v.title!=="string"||typeof v.description!=="string"||
     typeof v.commandVersion!=="number"||!Number.isSafeInteger(v.commandVersion)||!status(v.status)||typeof v.assignedAt!=="string")return null;
  let execution:Execution|null=null;
  if(v.execution!==null){
    if(!record(v.execution)||!status(v.execution.status)||typeof v.execution.version!=="number"||!Number.isSafeInteger(v.execution.version)||
      typeof v.execution.updatedAt!=="string"||!Number.isFinite(new Date(v.execution.updatedAt).getTime())||!Array.isArray(v.execution.files))return null;
    const e=v.execution;
    const files=(e.files as unknown[]).map((file:unknown)=>parseUploadedFile(file));if(files.some(file=>file===null))return null;
    const nullable=(x:unknown)=>x===null||typeof x==="string";
    if(!nullable(e.scheduledStart)||!nullable(e.scheduledEnd)||!nullable(e.scheduleSummary)||!nullable(e.progressSummary)||!nullable(e.submissionSummary)||!nullable(e.reviewSummary))return null;
    execution={status:e.status as Status,version:e.version as number,scheduledStart:e.scheduledStart as string|null,scheduledEnd:e.scheduledEnd as string|null,scheduleSummary:e.scheduleSummary as string|null,progressSummary:e.progressSummary as string|null,submissionSummary:e.submissionSummary as string|null,reviewSummary:e.reviewSummary as string|null,updatedAt:e.updatedAt as string,files:files as UploadedFile[]};
  }
  if(v.serviceId!==null&&typeof v.serviceId!=="string")return null;
  if(v.responseSummary!==null&&typeof v.responseSummary!=="string")return null;
  return {id:v.id,requestId:v.requestId,serviceId:v.serviceId as string|null,title:v.title,description:v.description,commandVersion:v.commandVersion,status:v.status,responseSummary:v.responseSummary as string|null,assignedAt:v.assignedAt,execution};
}
function parseExecution(v:unknown):Execution|null{
  if(!record(v)||!status(v.status)||typeof v.version!=="number"||!Number.isSafeInteger(v.version)||typeof v.updatedAt!=="string"||!Number.isFinite(new Date(v.updatedAt).getTime())||!Array.isArray(v.files))return null;
  const nullable=(x:unknown)=>x===null||typeof x==="string";
  if(!nullable(v.scheduledStart)||!nullable(v.scheduledEnd)||!nullable(v.scheduleSummary)||!nullable(v.progressSummary)||!nullable(v.submissionSummary)||!nullable(v.reviewSummary))return null;
  const files=(v.files as unknown[]).map((file:unknown)=>parseUploadedFile(file));if(files.some(file=>file===null))return null;
  return {status:v.status as Status,version:v.version as number,scheduledStart:v.scheduledStart as string|null,scheduledEnd:v.scheduledEnd as string|null,scheduleSummary:v.scheduleSummary as string|null,progressSummary:v.progressSummary as string|null,submissionSummary:v.submissionSummary as string|null,reviewSummary:v.reviewSummary as string|null,updatedAt:v.updatedAt as string,files:files as UploadedFile[]};
}
function parsePage(v:unknown):Page|null{
  if(!record(v)||typeof v.page!=="number"||typeof v.pageSize!=="number"||typeof v.hasMore!=="boolean"||!Array.isArray(v.items))return null;
  const items=v.items.map(parseAssignment);if(items.some(x=>x===null))return null;
  return {page:v.page,pageSize:v.pageSize,hasMore:v.hasMore,items:items as Assignment[]};
}
const statusLabels:Record<Status,string>={assigned:"در انتظار پاسخ",accepted:"پذیرفته‌شده",declined:"ردشده",scheduled:"زمان‌بندی‌شده",in_progress:"در حال اجرا",submitted:"تحویل‌شده برای بررسی",changes_requested:"نیازمند اصلاح",completed:"تکمیل‌شده"};
function parseUploadedFile(v:unknown):UploadedFile|null{
  if(!record(v)||typeof v.id!=="string"||typeof v.label!=="string"||typeof v.contentType!=="string"||typeof v.sha256!=="string"||
    typeof v.byteLength!=="number"||!Number.isSafeInteger(v.byteLength)||v.byteLength<1||typeof v.uploadedExecutionVersion!=="number"||
    !Number.isSafeInteger(v.uploadedExecutionVersion)||typeof v.createdAt!=="string"||!Number.isFinite(new Date(v.createdAt).getTime()))return null;
  return {id:v.id,label:v.label,contentType:v.contentType,sha256:v.sha256,byteLength:v.byteLength,uploadedExecutionVersion:v.uploadedExecutionVersion,createdAt:v.createdAt};
}
function encodeBase64(bytes:Uint8Array){
  let binary="";
  for(let offset=0;offset<bytes.length;offset+=0x8000)binary+=String.fromCharCode(...bytes.subarray(offset,Math.min(offset+0x8000,bytes.length)));
  return btoa(binary);
}
const numberFa=(n:number)=>new Intl.NumberFormat("fa-IR").format(n);
function dateFa(v:string){const d=new Date(v);return Number.isFinite(d.getTime())?new Intl.DateTimeFormat("fa-IR-u-ca-persian",{dateStyle:"medium",timeStyle:"short"}).format(d):"—";}
function toIso(local:string){const d=new Date(local);return Number.isFinite(d.getTime())?d.toISOString():null;}

export function ServicePartnerAssignmentsLive({mode,id=""}:{mode:Mode;id?:string}){
  const [items,setItems]=useState<Assignment[]>([]);
  const [assignment,setAssignment]=useState<Assignment|null>(null);
  const [page,setPage]=useState(1);
  const [hasMore,setHasMore]=useState(false);
  const [state,setState]=useState<LoadState>("loading");
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  const [decisionSummary,setDecisionSummary]=useState("");
  const [scheduleStart,setScheduleStart]=useState("");
  const [scheduleEnd,setScheduleEnd]=useState("");
  const [scheduleSummary,setScheduleSummary]=useState("");
  const [progressSummary,setProgressSummary]=useState("");
  const [reload,setReload]=useState(0);
  const [uploadedFiles,setUploadedFiles]=useState<UploadedFile[]>([]);
  const [pendingUpload,setPendingUpload]=useState<{file:File;key:string}|null>(null);
  const fileInput=useRef<HTMLInputElement|null>(null);

  const load=useCallback(async()=>{
    setState("loading");setNotice("");
    try{
      const response=await fetch(mode==="list"?`/api/service-partner/assignments?page=${page}&pageSize=20`:`/api/service-partner/assignments/${id}`,{cache:"no-store"});
      if(response.status===401||response.status===403){setState("unauthorized");return;}
      if(response.status===404){setState("missing");return;}
      if(!response.ok){setState("error");return;}
      const body:unknown=await response.json();
      if(mode==="list"){
        const parsed=parsePage(body);if(!parsed){setState("error");return;}
        setItems(parsed.items);setHasMore(parsed.hasMore);setState(parsed.items.length?"ready":"empty");
      }else{
        const parsed=parseAssignment(body);if(!parsed){setState("error");return;}
        setAssignment(parsed);if(parsed.execution)setUploadedFiles(parsed.execution.files);setState("ready");
      }
    }catch{setState("error");}
  },[mode,id,page,reload]);
  useEffect(()=>{void load();},[load]);

  async function send(path:string,payload:Record<string,unknown>){
    if(!assignment)return;
    setBusy(true);setNotice("");
    try{
      const response=await fetch(`/api/service-partner/assignments/${assignment.id}/${path}`,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(payload)});
      if(response.status===409){setNotice("وضعیت درخواست تغییر کرده است؛ اطلاعات تازه دریافت شد.");await load();return;}
      if(response.status===401||response.status===403){setState("unauthorized");return;}
      if(!response.ok){setNotice("ثبت انجام نشد. ورودی‌ها و دسترسی درخواست را بررسی کن.");return;}
      const responseBody:unknown=await response.json();
      if(path==="response"){
        const parsed=parseAssignment(responseBody);
        if(parsed){setAssignment(parsed);setNotice("تغییر ثبت شد.");}
        else {setNotice("پاسخ سرور معتبر نبود.");}
      }else{
        const parsed=parseExecution(responseBody);
        if(parsed&&assignment){setAssignment({...assignment,execution:parsed});setUploadedFiles(parsed.files);setNotice("تغییر ثبت شد.");}
        else {setNotice("پاسخ سرور معتبر نبود.");}
      }
    }catch{setNotice("ارتباط با سرویس برقرار نشد.");}
    finally{setBusy(false);}
  }
  async function respond(decision:"accepted"|"declined"){
    await send("response",{version:assignment?.commandVersion,decision,summary:decisionSummary.trim()});
  }
  async function schedule(){
    const start=toIso(scheduleStart),end=toIso(scheduleEnd),e=assignment?.execution;
    if(!start||!end||!e){setNotice("زمان شروع و پایان معتبر را وارد کن.");return;}
    await send("schedule",{version:e.version,scheduledStart:start,scheduledEnd:end,summary:scheduleSummary.trim()});
  }
  async function progress(action:"start"|"update"|"submit"){
    const e=assignment?.execution;if(!e)return;
    await send("execution",{version:e.version,action,summary:progressSummary.trim(),...(action==="submit"?{fileIds:uploadedFiles.map(file=>file.id)}:{})});
  }

  async function uploadSelected(){
    const current=assignment,selection=pendingUpload;
    if(!current?.execution||current.execution.status!=="in_progress"||!selection)return;
    if(uploadedFiles.length>=8){setNotice("برای هر گزارش حداکثر ۸ فایل قابل پیوست است.");return;}
    const {file,key}=selection;
    const image=["image/png","image/jpeg","image/webp"].includes(file.type);
    const isText=file.type==="text/plain"||file.name.toLowerCase().endsWith(".txt");
    if((!image&&!isText)||file.size<1||file.size>(image?5*1024*1024:1024*1024)||file.name.length>200){
      setNotice("فقط تصویر PNG/JPEG/WebP تا ۵ مگابایت یا فایل متنی تا ۱ مگابایت قابل ارسال است.");return;
    }
    setBusy(true);setNotice("");
    try{
      const bytes=new Uint8Array(await file.arrayBuffer());
      const response=await fetch(`/api/service-partner/assignments/${current.id}/files`,{
        method:"POST",headers:{"content-type":"application/json"},
        body:JSON.stringify({version:current.execution.version,idempotencyKey:key,kind:image?"image":"text",label:file.name,base64:encodeBase64(bytes)})
      });
      if(response.status===409){setNotice("نسخهٔ اجرا تغییر کرده است؛ اطلاعات تازه دریافت شد.");await load();return;}
      if(response.status===401||response.status===403){setState("unauthorized");return;}
      if(!response.ok){setNotice("بارگذاری انجام نشد؛ فایل یا دسترسی را بررسی کن.");return;}
      const body:unknown=await response.json();
      if(!record(body)||typeof body.version!=="number"||!Number.isSafeInteger(body.version)){setNotice("پاسخ بارگذاری معتبر نبود.");return;}
      const parsed=parseUploadedFile(body.file);
      if(!parsed){setNotice("اطلاعات فایل برگشتی معتبر نبود.");return;}
      setAssignment({...current,execution:{...current.execution,version:body.version as number}});
      setUploadedFiles(items=>items.some(item=>item.id===parsed.id)?items:[...items,parsed]);
      setPendingUpload(null);if(fileInput.current)fileInput.current.value="";
      setNotice("فایل خصوصی به درخواست پیوست شد.");
    }catch{setNotice("پاسخ بارگذاری دریافت نشد؛ با همان فایل دوباره تلاش کن.");}
    finally{setBusy(false);}
  }
  return <main className={styles.page} dir="rtl" lang="fa-IR">
    <header className={styles.header}>
      <div><p className={styles.eyebrow}>خانه نگارین / همکار خدمات</p><h1>{mode==="list"?"درخواست‌های تخصیص‌یافته":mode==="execution"?"برنامه و اجرای خدمت":"جزئیات درخواست"}</h1>
      <p className={styles.description}>فقط اطلاعات و دستورهای مجاز برای تخصیص همین سازمان و کاربر نمایش داده می‌شود.</p></div>
      <nav className={styles.nav}><a href="/service-partner/assigned-requests">درخواست‌ها</a>{assignment&&<a href={`/service-partner/schedule-and-execution?id=${assignment.id}`}>برنامه و اجرا</a>}</nav>
    </header>
    {notice&&<p className={styles.notice} role="status">{notice}</p>}
    {state==="loading"&&<p className={styles.notice} role="status">در حال دریافت اطلاعات…</p>}
    {state==="unauthorized"&&<p className={styles.notice} role="alert">برای این بخش نشست یا دسترسی همکار خدمات لازم است.</p>}
    {state==="missing"&&<p className={styles.notice} role="alert">درخواست پیدا نشد یا به این تخصیص دسترسی نداری.</p>}
    {state==="error"&&<section className={styles.notice} role="alert"><p>دریافت اطلاعات ناموفق بود.</p><button onClick={()=>setReload(n=>n+1)}>تلاش دوباره</button></section>}
    {state==="empty"&&<p className={styles.notice}>درخواستی برای نمایش وجود ندارد.</p>}
    {mode==="list"&&state==="ready"&&<section className={styles.panel}>
      <h2>فهرست درخواست‌ها</h2><div className={styles.tableWrap}><table><thead><tr><th>شناسه درخواست</th><th>نوع خدمت</th><th>وضعیت</th><th>تاریخ تخصیص</th><th>اقدام</th></tr></thead>
      <tbody>{items.map(item=><tr key={item.id}><td>{item.requestId}</td><td>{item.title}</td><td>{statusLabels[item.status]}</td><td>{dateFa(item.assignedAt)}</td><td><a href={`/service-partner/request-detail?id=${item.id}`}>مشاهده</a></td></tr>)}</tbody></table></div>
      <div className={styles.pagination}><button disabled={page<=1||busy} onClick={()=>setPage(n=>Math.max(1,n-1))}>قبلی</button><span>صفحهٔ {numberFa(page)}</span><button disabled={!hasMore||busy} onClick={()=>setPage(n=>n+1)}>بعدی</button></div>
    </section>}
    {mode!=="list"&&assignment&&state==="ready"&&<div className={styles.content}>
      <section className={styles.panel}>
        <h2>{assignment.title} · {statusLabels[assignment.status]}</h2><p>{assignment.description}</p>
        <dl className={styles.details}><div><dt>شناسه تخصیص</dt><dd>{assignment.id}</dd></div><div><dt>شناسه درخواست</dt><dd>{assignment.requestId}</dd></div><div><dt>تخصیص در</dt><dd>{dateFa(assignment.assignedAt)}</dd></div></dl>
        {assignment.responseSummary&&<p className={styles.summary}>پاسخ ثبت‌شده: {assignment.responseSummary}</p>}
      </section>
      {assignment.status==="assigned"&&<section className={styles.panel}>
        <h2>پاسخ به تخصیص</h2><label>توضیح کوتاه<textarea maxLength={2000} value={decisionSummary} onChange={e=>setDecisionSummary(e.target.value)}/></label>
        <div className={styles.actions}><button disabled={busy||!decisionSummary.trim()} onClick={()=>void respond("declined")}>رد درخواست</button><button disabled={busy||!decisionSummary.trim()} onClick={()=>void respond("accepted")}>پذیرش درخواست</button></div>
      </section>}
      {assignment.execution&&["accepted","scheduled"].includes(assignment.execution.status)&&<section className={styles.panel}>
        <h2>زمان‌بندی</h2><label>شروع<input type="datetime-local" value={scheduleStart} onChange={e=>setScheduleStart(e.target.value)}/></label><label>پایان<input type="datetime-local" value={scheduleEnd} onChange={e=>setScheduleEnd(e.target.value)}/></label><label>توضیح<textarea maxLength={2000} value={scheduleSummary} onChange={e=>setScheduleSummary(e.target.value)}/></label>
        <button disabled={busy||!scheduleStart||!scheduleEnd||!scheduleSummary.trim()} onClick={()=>void schedule()}>ثبت زمان‌بندی</button>
      </section>}
      {assignment.execution&&["scheduled","changes_requested","in_progress"].includes(assignment.execution.status)&&<section className={styles.panel}>
        <h2>ثبت پیشرفت یا تحویل گزارش متنی</h2>{assignment.execution.scheduledStart&&<p>شروع: {dateFa(assignment.execution.scheduledStart)} — پایان: {dateFa(assignment.execution.scheduledEnd??"")}</p>}
        {assignment.execution.reviewSummary&&<p className={styles.summary}>بازخورد نگارین: {assignment.execution.reviewSummary}</p>}
        <label>گزارش<textarea maxLength={2000} value={progressSummary} onChange={e=>setProgressSummary(e.target.value)}/></label>
        {assignment.execution.status==="in_progress"&&<div className={styles.attachments}>
          <label>پیوست خصوصی برای گزارش<input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp,text/plain,.txt" disabled={busy||uploadedFiles.length>=8} onChange={e=>{const file=e.target.files?.[0];if(file)setPendingUpload({file,key:crypto.randomUUID()});}}/></label>
          {pendingUpload&&<div className={styles.actions}><span>{pendingUpload.file.name} · {numberFa(pendingUpload.file.size)} بایت</span><button disabled={busy} onClick={()=>void uploadSelected()}>بارگذاری فایل</button></div>}
          {uploadedFiles.length>0&&<ul>{uploadedFiles.map(file=><li key={file.id}>{file.label} · {numberFa(file.byteLength)} بایت</li>)}</ul>}
          <p>تا ۸ فایل؛ تصویر حداکثر ۵ مگابایت و متن حداکثر ۱ مگابایت. فایل‌ها خصوصی هستند.</p>
        </div>}
        <div className={styles.actions}>{assignment.execution.status!=="in_progress"&&<button disabled={busy||!progressSummary.trim()} onClick={()=>void progress("start")}>شروع اجرا</button>}
        {assignment.execution.status==="in_progress"&&<><button disabled={busy||!progressSummary.trim()} onClick={()=>void progress("update")}>ثبت پیشرفت</button><button disabled={busy||!progressSummary.trim()} onClick={()=>void progress("submit")}>تحویل گزارش با {numberFa(uploadedFiles.length)} پیوست</button></>}</div>
      </section>}
      {assignment.execution&&<section className={styles.panel}><h2>وضعیت اجرا</h2><p>{statusLabels[assignment.execution.status]}</p>{assignment.execution.progressSummary&&<p>آخرین پیشرفت: {assignment.execution.progressSummary}</p>}{assignment.execution.submissionSummary&&<p>گزارش تحویل‌شده: {assignment.execution.submissionSummary}</p>}</section>}
    </div>}
  </main>;
}
