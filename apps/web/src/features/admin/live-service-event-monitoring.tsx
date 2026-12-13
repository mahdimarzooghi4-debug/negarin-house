"use client";

import {useCallback,useEffect,useState} from "react";
import styles from "./live-service-event-monitoring.module.css";

type Alert={code:string;severity:"warning"|"critical";source:string;observed:string|null;threshold:string|null};
type Snapshot={status:"healthy"|"degraded";asOf:string;scope:"internal_processing";database:"ok";redis:"ok"|"unavailable";queue:{workers:number;waiting:number;active:number;delayed:number;failed:number}|null;events:{pending:string;due:string;processed:string;dead:string;oldestDueAt:string|null;overdueSeconds:number|null};alerts:Alert[]};
type State="loading"|"ready"|"unauthorized"|"error";

const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const integer=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0;
const decimal=(v:unknown):v is string=>typeof v==="string"&&/^(0|[1-9][0-9]*)$/.test(v);
const iso=(v:unknown):v is string=>typeof v==="string"&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const fmt=(n:number|string)=>{try{return new Intl.NumberFormat("fa-IR").format(typeof n==="string"?BigInt(n):n);}catch{return "—";}};
const stamp=(v:string)=>new Intl.DateTimeFormat("fa-IR-u-ca-persian",{dateStyle:"medium",timeStyle:"short"}).format(new Date(v));
const alertText:Record<string,string>={
 service_event_dead_letters:"رویدادهایی در پایگاه داده به وضعیت نهایی خطا رسیده‌اند",
 redis_unavailable:"اتصال به Redis برقرار نیست",
 service_event_worker_missing:"Worker پردازش رویداد ثبت نشده است",
 queue_failed_jobs:"Job ناموفق در صف BullMQ وجود دارد",
 service_event_backlog_overdue:"قدیمی‌ترین رویداد آماده، بیش از آستانهٔ مجاز معطل مانده است"
};
function parse(v:unknown):Snapshot|null{
 if(!record(v)||!(v.status==="healthy"||v.status==="degraded")||!iso(v.asOf)||v.scope!=="internal_processing"||v.database!=="ok"||!(v.redis==="ok"||v.redis==="unavailable")||!record(v.events)||!Array.isArray(v.alerts))return null;
 const e=v.events;if(!decimal(e.pending)||!decimal(e.due)||!decimal(e.processed)||!decimal(e.dead)||(e.oldestDueAt!==null&&!iso(e.oldestDueAt))||(e.overdueSeconds!==null&&!integer(e.overdueSeconds)))return null;
 let queue:Snapshot["queue"]=null;
 if(v.queue!==null){if(!record(v.queue)||!integer(v.queue.workers)||!integer(v.queue.waiting)||!integer(v.queue.active)||!integer(v.queue.delayed)||!integer(v.queue.failed))return null;queue={workers:v.queue.workers,waiting:v.queue.waiting,active:v.queue.active,delayed:v.queue.delayed,failed:v.queue.failed};}
 const alerts:Alert[]=[];
 for(const a of v.alerts){if(!record(a)||!Object.prototype.hasOwnProperty.call(alertText,String(a.code))||!(a.severity==="warning"||a.severity==="critical")||typeof a.source!=="string"||(a.observed!==null&&typeof a.observed!=="string")||(a.threshold!==null&&typeof a.threshold!=="string"))return null;alerts.push({code:a.code as string,severity:a.severity,source:a.source,observed:a.observed as string|null,threshold:a.threshold as string|null});}
 if((v.status==="healthy")!==(alerts.length===0))return null;
 return {status:v.status,asOf:v.asOf,scope:"internal_processing",database:"ok",redis:v.redis,queue,events:{pending:e.pending,due:e.due,processed:e.processed,dead:e.dead,oldestDueAt:e.oldestDueAt as string|null,overdueSeconds:e.overdueSeconds as number|null},alerts};
}
export function AdminServiceEventMonitoringLive(){
 const [snapshot,setSnapshot]=useState<Snapshot|null>(null),[state,setState]=useState<State>("loading"),[updated,setUpdated]=useState("");
 const refresh=useCallback(async()=>{
  setState(current=>current==="ready"?"ready":"loading");
  try{const response=await fetch("/api/admin/service-event-outbox/monitoring",{cache:"no-store"});
   if(response.status===401||response.status===403){setState("unauthorized");return;}
   if(!response.ok){setState("error");return;}
   const data=parse(await response.json());if(!data){setState("error");return;}
   setSnapshot(data);setUpdated(new Date().toISOString());setState("ready");
  }catch{setState("error");}
 },[]);
 useEffect(()=>{void refresh();const timer=window.setInterval(()=>void refresh(),30000);return()=>window.clearInterval(timer);},[refresh]);
 return <main className={styles.page} dir="rtl">
  <header className={styles.header}><div><p className={styles.eyebrow}>نگارین · پنل عملیات</p><h1>پایش پردازش رویدادها</h1><p className={styles.description}>وضعیت پایگاه داده، Redis، صف و رویدادهای داخلی</p></div><button className={styles.refresh} onClick={()=>void refresh()} disabled={state==="loading"}>تازه‌سازی</button></header>
  <section className={styles.scope}>این پایش فقط پردازش داخلی را می‌سنجد؛ ثبت Worker به‌تنهایی تحویل موفق رویداد را ثابت نمی‌کند. ارسال هشدار به مقصد بیرونی در این نسخه تنظیم نشده است.</section>
  {state==="loading"&&<section className={styles.panel}>در حال دریافت وضعیت…</section>}
  {state==="unauthorized"&&<section className={styles.panel}>این اطلاعات فقط برای کارکنان مجاز حوزهٔ خدمات قابل مشاهده است.</section>}
  {state==="error"&&<section className={styles.panel} role="alert">دریافت وضعیت پایش ناموفق بود. اتصال را بررسی و دوباره تلاش کنید.<button className={styles.inline} onClick={()=>void refresh()}>تلاش دوباره</button></section>}
  {snapshot&&<div aria-live="polite">
   <section className={snapshot.status==="healthy"?styles.statusHealthy:styles.statusDegraded}><div><span className={styles.statusDot}/><strong>{snapshot.status==="healthy"?"وضعیت پایدار بر اساس سیگنال‌های موجود":"نیازمند بررسی عملیاتی"}</strong></div><p>آخرین نمونه‌برداری API: {stamp(snapshot.asOf)} · تازه‌سازی خودکار هر ۳۰ ثانیه</p></section>
   <section className={styles.grid}><article className={styles.panel}><h2>وابستگی‌ها</h2><dl className={styles.metrics}><div><dt>پایگاه داده</dt><dd className={styles.ok}>در دسترس</dd></div><div><dt>Redis</dt><dd className={snapshot.redis==="ok"?styles.ok:styles.bad}>{snapshot.redis==="ok"?"در دسترس":"قطع"}</dd></div><div><dt>Worker متصل</dt><dd>{fmt(snapshot.queue?.workers??0)}</dd></div><div><dt>Job در انتظار / فعال / با تأخیر</dt><dd>{fmt(snapshot.queue?.waiting??0)} / {fmt(snapshot.queue?.active??0)} / {fmt(snapshot.queue?.delayed??0)}</dd></div><div><dt>Job ناموفق در صف</dt><dd>{fmt(snapshot.queue?.failed??0)}</dd></div></dl></article>
    <article className={styles.panel}><h2>Outbox رویدادها</h2><dl className={styles.metrics}><div><dt>در انتظار</dt><dd>{fmt(snapshot.events.pending)}</dd></div><div><dt>آمادهٔ پردازش</dt><dd>{fmt(snapshot.events.due)}</dd></div><div><dt>پردازش‌شده</dt><dd>{fmt(snapshot.events.processed)}</dd></div><div><dt>خطای نهایی</dt><dd className={BigInt(snapshot.events.dead)>0n?styles.bad:styles.ok}>{fmt(snapshot.events.dead)}</dd></div><div><dt>قدیمی‌ترین رویداد آماده</dt><dd>{snapshot.events.oldestDueAt?stamp(snapshot.events.oldestDueAt):"—"}</dd></div><div><dt>مدت تأخیر</dt><dd>{snapshot.events.overdueSeconds===null?"—":fmt(snapshot.events.overdueSeconds)+" ثانیه"}</dd></div></dl></article>
   </section>
   <section className={styles.panel}><div className={styles.sectionHead}><h2>سیگنال‌های هشدار</h2><span>{fmt(snapshot.alerts.length)} هشدار فعال</span></div>{snapshot.alerts.length===0?<p className={styles.noAlerts}>هشداری بر اساس معیارهای فعلی گزارش نشده است.</p>:<ul className={styles.alerts}>{snapshot.alerts.map(a=><li key={a.code} className={a.severity==="critical"?styles.critical:styles.warning}><div><strong>{alertText[a.code]}</strong><span>{a.severity==="critical"?"بحرانی":"هشدار"} · {a.source}</span></div><p>مقدار مشاهده‌شده: {a.observed??"نامشخص"} · آستانه: {a.threshold??"—"}</p></li>)}</ul>}</section>
   <p className={styles.timestamp}>دریافت پنل: {updated?stamp(updated):"—"}</p>
  </div>}
 </main>;
}
