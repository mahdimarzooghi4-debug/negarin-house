"use client";

import {useCallback,useEffect,useRef,useState} from "react";
import Link from "next/link";
import styles from "./live-service-event-operations.module.css";

type EventState="pending"|"processed"|"dead";
type EventRow={sourceEventId:string;state:EventState;generation:number;attempts:number;availableAt:string;processedAt:string|null;failedAt:string|null;lastFailure:string|null;source:{requestId:string;version:number;action:string;createdAt:string};receipt:{consumer:string;processedAt:string}|null};
type Page={items:EventRow[];page:number;pageSize:number;hasMore:boolean};
type Audit={id:string;generation:number;actorUserId:string;reason:string;priorFailedAt:string;priorAttempts:number;priorFailure:string;createdAt:string};
type History={current:EventRow;items:Audit[];page:number;pageSize:number;hasMore:boolean};
type Load="loading"|"ready"|"empty"|"unauthorized"|"error";

const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const text=(v:unknown):v is string=>typeof v==="string";
const nullable=(v:unknown):v is string|null=>v===null||typeof v==="string";
const int=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0;
const iso=(v:unknown):v is string=>typeof v==="string"&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const fmt=(n:number)=>new Intl.NumberFormat("fa-IR").format(n);
const date=(v:string)=>new Intl.DateTimeFormat("fa-IR-u-ca-persian",{dateStyle:"medium",timeStyle:"short"}).format(new Date(v));
const labels:Record<EventState,string>={pending:"در انتظار",processed:"پردازش‌شده",dead:"خطای نهایی"};
function parseEvent(v:unknown):EventRow|null{
 if(!record(v)||!text(v.sourceEventId)||!(v.state==="pending"||v.state==="processed"||v.state==="dead")||!int(v.generation)||!int(v.attempts)||!iso(v.availableAt)||(v.processedAt!==null&&!iso(v.processedAt))||(v.failedAt!==null&&!iso(v.failedAt))||!nullable(v.lastFailure)||!record(v.source)||!text(v.source.requestId)||!int(v.source.version)||!text(v.source.action)||!iso(v.source.createdAt))return null;
 let receipt:EventRow["receipt"]=null;
 if(v.receipt!==null){if(!record(v.receipt)||!text(v.receipt.consumer)||!iso(v.receipt.processedAt))return null;receipt={consumer:v.receipt.consumer,processedAt:v.receipt.processedAt};}
 return {sourceEventId:v.sourceEventId,state:v.state,generation:v.generation,attempts:v.attempts,availableAt:v.availableAt,processedAt:v.processedAt as string|null,failedAt:v.failedAt as string|null,lastFailure:v.lastFailure,source:{requestId:v.source.requestId,version:v.source.version,action:v.source.action,createdAt:v.source.createdAt},receipt};
}
function parsePage(v:unknown):Page|null{
 if(!record(v)||!Array.isArray(v.items)||!int(v.page)||v.page<1||!int(v.pageSize)||v.pageSize<1||typeof v.hasMore!=="boolean")return null;
 const items=v.items.map(parseEvent);if(items.some(x=>x===null))return null;
 return {items:items as EventRow[],page:v.page,pageSize:v.pageSize,hasMore:v.hasMore};
}
function parseAudit(v:unknown):Audit|null{
 if(!record(v)||!text(v.id)||!int(v.generation)||!text(v.actorUserId)||!text(v.reason)||!iso(v.priorFailedAt)||!int(v.priorAttempts)||!text(v.priorFailure)||!iso(v.createdAt))return null;
 return {id:v.id,generation:v.generation,actorUserId:v.actorUserId,reason:v.reason,priorFailedAt:v.priorFailedAt,priorAttempts:v.priorAttempts,priorFailure:v.priorFailure,createdAt:v.createdAt};
}
function parseHistory(v:unknown):History|null{
 if(!record(v)||!Array.isArray(v.items)||!int(v.page)||v.page<1||!int(v.pageSize)||v.pageSize<1||typeof v.hasMore!=="boolean")return null;
 const current=parseEvent(v.current),items=v.items.map(parseAudit);if(!current||items.some(x=>x===null))return null;
 return {current,items:items as Audit[],page:v.page,pageSize:v.pageSize,hasMore:v.hasMore};
}
const failureLabel=(v:string|null)=>v==="internal_consumer_failed"?"پردازش داخلی ناموفق بود":v===null?"ثبت نشده":"خطای ثبت‌شده";

export function AdminServiceEventOperationsLive(){
 const [stateFilter,setStateFilter]=useState<EventState|"all">("dead"),[pageNumber,setPageNumber]=useState(1),[page,setPage]=useState<Page|null>(null),[load,setLoad]=useState<Load>("loading");
 const [history,setHistory]=useState<Record<string,History>>({}),[busy,setBusy]=useState<string|null>(null),[reason,setReason]=useState<Record<string,string>>({}),[notice,setNotice]=useState("");
 const requestKeys=useRef(new Map<string,string>());
 const loadPage=useCallback(async()=>{
  setLoad(current=>current==="ready"?"ready":"loading");setNotice("");
  const params=new URLSearchParams({page:String(pageNumber),pageSize:"20"});if(stateFilter!=="all")params.set("state",stateFilter);
  try{const r=await fetch("/api/admin/service-event-outbox?"+params.toString(),{cache:"no-store"});
   if(r.status===401||r.status===403){setLoad("unauthorized");return;}if(!r.ok){setLoad("error");return;}
   const parsed=parsePage(await r.json());if(!parsed){setLoad("error");return;}setPage(parsed);setLoad(parsed.items.length?"ready":"empty");
  }catch{setLoad("error");}
 },[pageNumber,stateFilter]);
 useEffect(()=>{void loadPage();},[loadPage]);
 const loadHistory=async(id:string)=>{
  setBusy(id);try{const r=await fetch("/api/admin/service-event-outbox/"+id+"/history?page=1&pageSize=20",{cache:"no-store"});
   if(r.status===401||r.status===403){setNotice("برای مشاهدهٔ سوابق، دسترسی حوزهٔ خدمات لازم است.");return;}
   if(!r.ok){setNotice("سوابق دریافت نشد؛ وضعیت ممکن است تغییر کرده باشد.");return;}
   const h=parseHistory(await r.json());if(!h){setNotice("ساختار سابقهٔ رویداد معتبر نیست.");return;}
   setHistory(curr=>({...curr,[id]:h}));
  }catch{setNotice("دریافت سوابق ناموفق بود.");}finally{setBusy(null);}
 };
 const redrive=async(row:EventRow)=>{
  const why=(reason[row.sourceEventId]??"").trim();
  if(!why||why.length>1000){setNotice("علت بازیابی را در بازهٔ ۱ تا ۱۰۰۰ نویسه وارد کنید.");return;}
  if(row.state!=="dead"||row.failedAt===null||row.attempts!==5||row.lastFailure!=="internal_consumer_failed"||row.receipt){setNotice("این رویداد با وضعیت فعلی شرایط بازیابی ندارد.");return;}
  if(!window.confirm("رویداد با نسل "+fmt(row.generation)+" برای پردازش مجدد زمان‌بندی شود؟ علت و هویت مسئول ثبت می‌شود. هیچ دادهٔ تجاری یا پرداختی تغییر نمی‌کند."))return;
  const fingerprint=[row.sourceEventId,row.generation,row.failedAt,why].join("|");
  let key=requestKeys.current.get(fingerprint);if(!key){key=window.crypto.randomUUID();requestKeys.current.set(fingerprint,key);}
  setBusy(row.sourceEventId);setNotice("");
  try{const r=await fetch("/api/admin/service-event-outbox/"+row.sourceEventId+"/redrive",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({generation:row.generation,failedAt:row.failedAt,idempotencyKey:key,reason:why})});
   if(r.status===401||r.status===403){setNotice("بازیابی به هر دو مجوز حوزهٔ خدمات و تنظیمات نیاز دارد.");return;}
   if(r.status===409){setNotice("وضعیت رویداد یا نسل آن تغییر کرده است. فهرست را تازه‌سازی و دوباره بررسی کنید.");return;}
   if(!r.ok){setNotice("درخواست بازیابی ثبت نشد.");return;}
   const result=await r.json();if(!record(result)){setNotice("پاسخ بازیابی با قرارداد مورد انتظار سازگار نیست؛ سوابق را تازه‌سازی کنید.");return;}const current=parseEvent(result.current),audit=result.redrive;if(!current||!record(audit)||!int(audit.generation)||current.state!=="pending"||current.generation!==row.generation+1||current.attempts!==0){setNotice("پاسخ بازیابی با قرارداد مورد انتظار سازگار نیست؛ سوابق را تازه‌سازی کنید.");return;}
   requestKeys.current.delete(fingerprint);setNotice("بازیابی ثبت شد. رویداد در صف داخلی قرار گرفت؛ نتیجهٔ پردازش را جداگانه پایش کنید.");await loadPage();
  }catch{setNotice("نتیجهٔ درخواست نامشخص است. با همان علت دوباره تلاش کنید تا همان کلید تکرارپذیری به کار رود.");}finally{setBusy(null);}
 };
 const setFilter=(v:EventState|"all")=>{setStateFilter(v);setPageNumber(1);};
 return <main className={styles.page} dir="rtl">
  <header className={styles.header}><div><p className={styles.eyebrow}>نگارین · پنل عملیات</p><h1>مدیریت رویدادهای داخلی</h1><p className={styles.description}>مشاهدهٔ صف Outbox، تاریخچهٔ بازیابی و زمان‌بندی کنترل‌شدهٔ رویدادهای واجدشرایط</p></div><div className={styles.headerActions}><Link className={styles.link} href="/admin/monitoring">پایش سلامت</Link><button className={styles.refresh} onClick={()=>void loadPage()} disabled={load==="loading"}>تازه‌سازی صف</button></div></header>
  <section className={styles.notice}>مشاهده به مجوز حوزهٔ خدمات و بازیابی به مجوزهای هم‌زمان خدمات و تنظیمات نیاز دارد. بازیابی فقط رویداد داخلی را دوباره در صف می‌گذارد و به‌تنهایی تحویل موفق یا اجرای عملیات تجاری را ثابت نمی‌کند.</section>
  {notice&&<section className={styles.notice} role="status">{notice}</section>}
  <section className={styles.panel}><div className={styles.toolbar}><label>وضعیت رویداد<select value={stateFilter} onChange={e=>setFilter(e.target.value as EventState|"all")}><option value="dead">خطای نهایی</option><option value="pending">در انتظار</option><option value="processed">پردازش‌شده</option><option value="all">همه</option></select></label><span>هر صفحه حداکثر ۲۰ رویداد</span></div></section>
  {load==="loading"&&<section className={styles.panel}>در حال دریافت رویدادها…</section>}
  {load==="unauthorized"&&<section className={styles.panel}>این فهرست فقط برای کارکنان مجاز حوزهٔ خدمات قابل مشاهده است.</section>}
  {load==="error"&&<section className={styles.panel} role="alert">دریافت فهرست ناموفق بود.<button className={styles.inline} onClick={()=>void loadPage()}>تلاش دوباره</button></section>}
  {load==="empty"&&<section className={styles.panel}>رویدادی در این فیلتر پیدا نشد.</section>}
  {load==="ready"&&page&&<section className={styles.list}>{page.items.map(row=><article className={styles.card} key={row.sourceEventId}>
   <div className={styles.cardHead}><div><h2>{labels[row.state]}</h2><p>رویداد <bdi>{row.sourceEventId}</bdi></p></div><span className={row.state==="dead"?styles.badgeDanger:styles.badge}>{labels[row.state]}</span></div>
   <dl className={styles.details}><div><dt>عملیات منبع</dt><dd>{row.source.action} · نسخه {fmt(row.source.version)}</dd></div><div><dt>نسل / تعداد تلاش</dt><dd>{fmt(row.generation)} / {fmt(row.attempts)}</dd></div><div><dt>زمان آماده‌سازی</dt><dd>{date(row.availableAt)}</dd></div><div><dt>زمان خطا</dt><dd>{row.failedAt?date(row.failedAt):"—"}</dd></div><div><dt>آخرین وضعیت خطا</dt><dd>{failureLabel(row.lastFailure)}</dd></div><div><dt>رسید مصرف‌کننده</dt><dd>{row.receipt?row.receipt.consumer+" · "+date(row.receipt.processedAt):"ثبت نشده"}</dd></div></dl>
   <div className={styles.actions}><button className={styles.secondary} disabled={busy===row.sourceEventId} onClick={()=>void loadHistory(row.sourceEventId)}>{history[row.sourceEventId]?"تازه‌سازی تاریخچه":"مشاهدهٔ تاریخچه"}</button></div>
   {history[row.sourceEventId]&&<section className={styles.history}><h3>تاریخچهٔ تغییرات بازیابی</h3>{(history[row.sourceEventId]?.items.length??0)===0?<p>سابقهٔ بازیابی ثبت نشده است.</p>:<ol>{history[row.sourceEventId]?.items.map(item=><li key={item.id}><strong>نسل {fmt(item.generation)}</strong> · {date(item.createdAt)}<p>مسئول: <bdi>{item.actorUserId}</bdi> · علت: {item.reason}</p><small>وضعیت قبلی: {failureLabel(item.priorFailure)} · تلاش‌ها: {fmt(item.priorAttempts)}</small></li>)}</ol>}</section>}
   {row.state==="dead"&&<div className={styles.recovery}><label>دلیل بازیابی (اجباری)<textarea maxLength={1000} value={reason[row.sourceEventId]??""} onChange={e=>setReason(curr=>({...curr,[row.sourceEventId]:e.target.value}))} placeholder="علت بررسی و زمان‌بندی مجدد را بنویسید"/></label><p>درخواست با نسل {fmt(row.generation)} و زمان خطای نمایش‌داده‌شده ارسال می‌شود. اگر وضعیت تغییر کرده باشد، سرور درخواست را رد می‌کند.</p><button className={styles.submit} disabled={busy===row.sourceEventId||!row.failedAt||row.attempts!==5||row.lastFailure!=="internal_consumer_failed"||!!row.receipt} onClick={()=>void redrive(row)}>{busy===row.sourceEventId?"در حال ثبت…":"ثبت بازیابی با تأیید"}</button></div>}
  </article>)}</section>}
  {page&&<div className={styles.pagination}><button disabled={pageNumber<=1||load==="loading"} onClick={()=>setPageNumber(p=>Math.max(1,p-1))}>قبلی</button><span>صفحهٔ {fmt(pageNumber)}</span><button disabled={!page.hasMore||load==="loading"} onClick={()=>setPageNumber(p=>p+1)}>بعدی</button></div>}
 </main>;
}
