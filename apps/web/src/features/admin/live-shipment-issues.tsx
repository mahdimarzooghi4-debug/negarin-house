"use client";

import {useCallback,useEffect,useState} from "react";
import styles from "./live-shipment-issues.module.css";

type Status="open"|"in_review"|"closed";
type Resolution="customer_follow_up_complete"|"referred_for_refund_review";
type Issue={shipmentId:string;orderId:string;status:Status;version:number;kind:string;description:string;reportedAt:string;resolution:Resolution|null;resolutionSummary:string|null};
type Event={version:number;fromStatus:Status;toStatus:Status;resolution:Resolution|null;summary:string;actorUserId:string;createdAt:string};
type Detail=Issue&{carrierName:string;trackingCode:string;history:Event[]};
type Page={page:number;pageSize:number;hasMore:boolean;items:Issue[]};
type Load="loading"|"ready"|"empty"|"unauthorized"|"error";

const statusLabel:Record<Status,string>={open:"باز",in_review:"در حال بررسی",closed:"بسته‌شده"};
const resolutionLabel:Record<Resolution,string>={customer_follow_up_complete:"پیگیری با مشتری انجام شد",referred_for_refund_review:"ارجاع برای بررسی مالی"};
const issueLabel:Record<string,string>={not_received:"مرسوله دریافت نشده",damaged:"آسیب‌دیدگی",wrong_items:"اقلام اشتباه",missing_items:"کسری اقلام"};
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const text=(v:unknown):v is string=>typeof v==="string";
const integer=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0;
const iso=(v:unknown):v is string=>typeof v==="string"&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const status=(v:unknown):v is Status=>v==="open"||v==="in_review"||v==="closed";
const resolution=(v:unknown):v is Resolution=>v==="customer_follow_up_complete"||v==="referred_for_refund_review";
const date=(v:string)=>new Intl.DateTimeFormat("fa-IR-u-ca-persian",{dateStyle:"medium",timeStyle:"short"}).format(new Date(v));
const number=(v:number)=>new Intl.NumberFormat("fa-IR").format(v);

function parseIssue(v:unknown):Issue|null{
 if(!record(v)||!text(v.shipmentId)||!text(v.orderId)||!status(v.status)||!integer(v.version)||!text(v.kind)||!text(v.description)||!iso(v.reportedAt)||
   !(v.resolution===null||resolution(v.resolution))||!(v.resolutionSummary===null||text(v.resolutionSummary)))return null;
 return {shipmentId:v.shipmentId,orderId:v.orderId,status:v.status,version:v.version,kind:v.kind,description:v.description,reportedAt:v.reportedAt,resolution:v.resolution,resolutionSummary:v.resolutionSummary};
}
function parsePage(v:unknown,page:number):Page|null{
 if(!record(v)||v.page!==page||!integer(v.pageSize)||v.pageSize<1||v.pageSize>50||typeof v.hasMore!=="boolean"||!Array.isArray(v.items)||v.items.length>v.pageSize)return null;
 const items=v.items.map(parseIssue);if(items.some(i=>i===null))return null;
 return {page,pageSize:v.pageSize,hasMore:v.hasMore,items:items as Issue[]};
}
function parseDetail(v:unknown):Detail|null{
 const issue=parseIssue(v);
 if(!issue||!record(v)||!text(v.carrierName)||!text(v.trackingCode)||!Array.isArray(v.history))return null;
 const history:Event[]=[];
 for(const raw of v.history){
  if(!record(raw)||!integer(raw.version)||!status(raw.fromStatus)||!status(raw.toStatus)||
   !(raw.resolution===null||resolution(raw.resolution))||!text(raw.summary)||!text(raw.actorUserId)||!iso(raw.createdAt))return null;
  history.push({version:raw.version,fromStatus:raw.fromStatus,toStatus:raw.toStatus,resolution:raw.resolution,summary:raw.summary,actorUserId:raw.actorUserId,createdAt:raw.createdAt});
 }
 return {...issue,carrierName:v.carrierName,trackingCode:v.trackingCode,history};
}
async function json(response:Response):Promise<unknown>{try{return await response.json();}catch{return null;}}

export function AdminShipmentIssuesLive(){
 const [filter,setFilter]=useState<Status>("open"),[page,setPage]=useState(1),[data,setData]=useState<Page|null>(null),[load,setLoad]=useState<Load>("loading");
 const [selected,setSelected]=useState<string|null>(null),[detail,setDetail]=useState<Detail|null>(null),[detailLoad,setDetailLoad]=useState<Load>("loading");
 const [summary,setSummary]=useState(""),[resolutionChoice,setResolutionChoice]=useState<Resolution>("customer_follow_up_complete");
 const [busy,setBusy]=useState(false),[message,setMessage]=useState("");

 const loadPage=useCallback(async(signal?:AbortSignal)=>{
  setLoad("loading");setMessage("");
  try{
   const q=new URLSearchParams({status:filter,page:String(page),pageSize:"20"});
   const r=await fetch("/api/admin/shipment-issues?"+q.toString(),{cache:"no-store",signal});
   if(r.status===401||r.status===403){setLoad("unauthorized");return;}
   if(!r.ok){setLoad("error");return;}
   const parsed=parsePage(await json(r),page);if(!parsed){setLoad("error");return;}
   setData(parsed);setLoad(parsed.items.length?"ready":"empty");
  }catch{if(!signal?.aborted)setLoad("error");}
 },[filter,page]);

 useEffect(()=>{const c=new AbortController();void loadPage(c.signal);return()=>c.abort();},[loadPage]);
 useEffect(()=>{
  if(!selected){setDetail(null);return;}
  const c=new AbortController();setDetail(null);setDetailLoad("loading");setSummary("");
  void (async()=>{
   try{const r=await fetch("/api/admin/shipment-issues/"+selected,{cache:"no-store",signal:c.signal});
    if(r.status===401||r.status===403){setDetailLoad("unauthorized");return;}
    if(!r.ok){setDetailLoad("error");return;}
    const parsed=parseDetail(await json(r));if(!parsed||parsed.shipmentId!==selected){setDetailLoad("error");return;}
    setDetail(parsed);setDetailLoad("ready");
   }catch{if(!c.signal.aborted)setDetailLoad("error");}
  })();
  return()=>c.abort();
 },[selected]);

 const refresh=()=>void loadPage();
 async function submit(target:"in_review"|"closed"){
  if(!detail||busy)return;
  const note=summary.trim();if(!note){setMessage("خلاصهٔ اقدام را وارد کنید.");return;}
  if(!window.confirm(target==="closed"?"بستن این پرونده با جمع‌بندی ثبت‌شده انجام شود؟":"وضعیت این پرونده به‌روزرسانی شود؟"))return;
  setBusy(true);setMessage("");
  try{
   const body={version:detail.version,status:target,summary:note,...(target==="closed"?{resolution:resolutionChoice}:{})};
   const r=await fetch("/api/admin/shipment-issues/"+detail.shipmentId,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
   const value=await json(r);
   if(r.status===409){setMessage("نسخهٔ پرونده تغییر کرده؛ جزئیات را تازه‌سازی و دوباره بررسی کنید.");setDetailLoad("error");return;}
   if(r.status===401||r.status===403){setMessage("مجوز رسیدگی به پرونده‌ها در این نشست فعال نیست.");return;}
   const updated=r.ok?parseDetail(value):null;
   if(!updated){setMessage("ثبت اقدام انجام نشد. وضعیت تازهٔ پرونده را دریافت کنید.");setDetailLoad("error");return;}
   setDetail(updated);setSummary("");
   await loadPage();setMessage("اقدام ثبت شد؛ هیچ بازپرداخت یا جابه‌جایی وجهی انجام نشده است.");
  }catch{setMessage("ارتباط قطع شد؛ نتیجه را با تازه‌سازی پرونده بررسی کنید.");setDetailLoad("error");}
  finally{setBusy(false);}
 }
 const target: "in_review"|"closed"|null=detail?.status==="open"||detail?.status==="closed"?"in_review":detail?.status==="in_review"?"closed":null;
 return <main className={styles.page} dir="rtl">
  <header className={styles.header}><div><p className={styles.eyebrow}>نگارین · پنل عملیات</p><h1>رسیدگی به مسائل ارسال</h1><p className={styles.description}>صف شکایت‌های مرسوله برای مسئولان دارای دسترسی سفارش‌ها</p></div><div className={styles.actions}><a href="/admin/finance">عملیات مالی</a><button onClick={refresh} disabled={load==="loading"}>تازه‌سازی صف</button></div></header>
  <section className={styles.notice}>ثبت تصمیم فقط وضعیت پرونده و سابقهٔ رسیدگی را تغییر می‌دهد. این صفحه تحویل مرسوله را تأیید نمی‌کند و وجهی را بازپرداخت یا جابه‌جا نمی‌کند.</section>
  {message&&<section className={styles.notice} role="status">{message}</section>}
  <nav className={styles.filters} aria-label="فیلتر وضعیت پرونده">
   {(["open","in_review","closed"] as const).map(s=><button key={s} aria-current={filter===s?"page":undefined} onClick={()=>{setFilter(s);setPage(1);setSelected(null);}}>{statusLabel[s]}</button>)}
  </nav>
  {load==="loading"&&<section className={styles.panel}>در حال دریافت پرونده‌ها…</section>}
  {(load==="error"||load==="unauthorized")&&<section className={styles.panel} role="alert"><p>{load==="unauthorized"?"این صفحه برای مسئولان دارای مجوز سفارش‌هاست.":"دریافت صف انجام نشد؛ اتصال و مجوز را بررسی کنید."}</p><button onClick={refresh}>تلاش دوباره</button></section>}
  {load==="empty"&&<section className={styles.panel}>در این وضعیت پرونده‌ای وجود ندارد.</section>}
  {load==="ready"&&data&&<section className={styles.list}>{data.items.map(issue=><article className={styles.card} key={issue.shipmentId}>
   <button className={styles.cardButton} onClick={()=>setSelected(selected===issue.shipmentId?null:issue.shipmentId)} aria-expanded={selected===issue.shipmentId}>
    <span><strong>{issueLabel[issue.kind]??issue.kind}</strong><small>سفارش <bdi>{issue.orderId}</bdi></small></span><span className={styles.badge}>{statusLabel[issue.status]}</span>
   </button>
   <p className={styles.description}>{issue.description}</p><p className={styles.meta}>ثبت {date(issue.reportedAt)} · نسخه {number(issue.version)}</p>
   {selected===issue.shipmentId&&<div className={styles.detail}>
    {detailLoad==="loading"&&<p>در حال دریافت جزئیات…</p>}
    {(detailLoad==="error"||detailLoad==="unauthorized")&&<div role="alert"><p>{detailLoad==="unauthorized"?"مجوز مشاهدهٔ جزئیات کافی نیست.":"جزئیات دریافت نشد یا نسخه تغییر کرده است."}</p><button onClick={()=>setSelected(null)}>بستن و انتخاب دوباره</button></div>}
    {detailLoad==="ready"&&detail&&<><dl className={styles.facts}><div><dt>شرکت حمل اعلام‌شده</dt><dd>{detail.carrierName}</dd></div><div><dt>کد رهگیری اعلام‌شده</dt><dd><bdi>{detail.trackingCode}</bdi></dd></div><div><dt>شناسه مرسوله</dt><dd><bdi>{detail.shipmentId}</bdi></dd></div></dl>
     {detail.resolution&&<p className={styles.outcome}>نتیجهٔ فعلی: {resolutionLabel[detail.resolution]}{detail.resolutionSummary?(" · "+detail.resolutionSummary):""}</p>}
     <h2>تاریخچهٔ رسیدگی</h2>{detail.history.length===0?<p className={styles.meta}>هنوز اقدامی ثبت نشده است.</p>:<ol className={styles.history}>{detail.history.map((event,i)=><li key={event.version+"-"+i}><strong>{statusLabel[event.toStatus]}</strong><span>نسخه {number(event.version)} · {date(event.createdAt)}</span><p>{event.summary}</p>{event.resolution&&<small>{resolutionLabel[event.resolution]}</small>}</li>)}</ol>}
     {target&&<form className={styles.form} onSubmit={e=>{e.preventDefault();void submit(target);}}>
      <h2>{target==="closed"?"بستن پرونده":"شروع یا ادامهٔ بررسی"}</h2>
      {target==="closed"&&<label>نتیجهٔ رسیدگی<select value={resolutionChoice} onChange={e=>setResolutionChoice(e.target.value as Resolution)}><option value="customer_follow_up_complete">پیگیری با مشتری انجام شد</option><option value="referred_for_refund_review">ارجاع برای بررسی مالی</option></select></label>}
      <label>خلاصهٔ اقدام<textarea value={summary} onChange={e=>setSummary(e.target.value)} maxLength={2000} required placeholder="اقدام انجام‌شده یا نتیجهٔ بررسی را ثبت کنید."/></label>
      <button disabled={busy}>{busy?"در حال ثبت…":target==="closed"?"ثبت و بستن پرونده":"ثبت انتقال به بررسی"}</button>
     </form>}
    </>}
   </div>}
  </article>)}</section>}
  {data&&data.items.length>0&&<div className={styles.pagination}><button disabled={page<=1||load==="loading"} onClick={()=>setPage(p=>Math.max(1,p-1))}>قبلی</button><span>صفحهٔ {number(page)}</span><button disabled={!data.hasMore||load==="loading"} onClick={()=>setPage(p=>p+1)}>بعدی</button></div>}
 </main>;
}
