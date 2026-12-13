"use client";

import {useCallback,useEffect,useState} from "react";
import Link from "next/link";
import styles from "./live-finance-operations.module.css";

type ReconcileEvent={version:number;status:string;reason:string|null;createdAt:string};
type PaymentRow={id:string;orderId:string;provider:string;amountToman:string;status:string;version:number;createdAt:string;updatedAt:string;order:{status:string;paymentStatus:string;version:number;reservedUntil:string;quote:{shippingFeeToman:string;payableToman:string;expiresAt:string}|null|null};receipt:{amount:string;unit:string;receivedAt:string}|null;events:ReconcileEvent[]};
type Page<T>={items:T[];page:number;pageSize:number;hasMore:boolean};
type RefundReview={issueVersion:number;decision:"approved"|"rejected";amountToman:string|null;reason:string;actorUserId:string;reviewedAt:string;executionStatus:"not_executed"};
type RefundRow={shipmentId:string;orderId:string;issueVersion:number;status:string;resolution:string;kind:string;description:string;merchandiseSubtotalToman:string;reviews:RefundReview[]};
type EventPage={attemptId:string;page:number;pageSize:number;hasMore:boolean;items:ReconcileEvent[]};
type Mode="payments"|"refunds";
type Load="loading"|"ready"|"empty"|"unauthorized"|"error";

const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const int=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0;
const str=(v:unknown):v is string=>typeof v==="string";
const nullable=(v:unknown):v is string|null=>v===null||typeof v==="string";
const iso=(v:unknown):v is string=>typeof v==="string"&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const money=(v:string)=>{try{return new Intl.NumberFormat("fa-IR").format(BigInt(v))+" تومان";}catch{return "—";}};
const date=(v:string)=>new Intl.DateTimeFormat("fa-IR-u-ca-persian",{dateStyle:"medium",timeStyle:"short"}).format(new Date(v));
function parseEvent(v:unknown):ReconcileEvent|null{
 if(!record(v)||!int(v.version)||!str(v.status)||!nullable(v.reason)||!iso(v.createdAt))return null;
 return {version:v.version,status:v.status,reason:v.reason,createdAt:v.createdAt};
}
function parsePayment(v:unknown):PaymentRow|null{
 if(!record(v)||!str(v.id)||!str(v.orderId)||!str(v.provider)||!str(v.amountToman)||!str(v.status)||!int(v.version)||!iso(v.createdAt)||!iso(v.updatedAt)||!record(v.order)||!(v.order.quote===null||record(v.order.quote))||!Array.isArray(v.events))return null;
 const o=v.order,q=o.quote;
 if(!str(o.status)||!str(o.paymentStatus)||!int(o.version)||!iso(o.reservedUntil))return null;
 if(q!==null&&(!record(q)||!str(q.shippingFeeToman)||!str(q.payableToman)||!iso(q.expiresAt)))return null;
 let receipt:PaymentRow["receipt"]=null;
 if(v.receipt!==null){if(!record(v.receipt)||!str(v.receipt.amount)||!str(v.receipt.unit)||!iso(v.receipt.receivedAt))return null;receipt={amount:v.receipt.amount,unit:v.receipt.unit,receivedAt:v.receipt.receivedAt};}
 const events=v.events.map(parseEvent);if(events.some(x=>x===null))return null;
 return {id:v.id,orderId:v.orderId,provider:v.provider,amountToman:v.amountToman,status:v.status,version:v.version,createdAt:v.createdAt,updatedAt:v.updatedAt,order:{status:o.status,paymentStatus:o.paymentStatus,version:o.version,reservedUntil:o.reservedUntil,quote:q===null?null:{shippingFeeToman:q.shippingFeeToman as string,payableToman:q.payableToman as string,expiresAt:q.expiresAt as string}},receipt,events:events as ReconcileEvent[]};
}
function parseRefund(v:unknown):RefundRow|null{
 if(!record(v)||!str(v.shipmentId)||!str(v.orderId)||!int(v.issueVersion)||!str(v.status)||!str(v.resolution)||!str(v.kind)||!str(v.description)||!str(v.merchandiseSubtotalToman)||!Array.isArray(v.reviews))return null;
 const reviews:RefundReview[]=[];
 for(const raw of v.reviews){if(!record(raw)||!int(raw.issueVersion)||!(raw.decision==="approved"||raw.decision==="rejected")||!nullable(raw.amountToman)||!str(raw.reason)||!str(raw.actorUserId)||!iso(raw.reviewedAt)||raw.executionStatus!=="not_executed")return null;
  reviews.push({issueVersion:raw.issueVersion,decision:raw.decision,amountToman:raw.amountToman,reason:raw.reason,actorUserId:raw.actorUserId,reviewedAt:raw.reviewedAt,executionStatus:"not_executed"});}
 return {shipmentId:v.shipmentId,orderId:v.orderId,issueVersion:v.issueVersion,status:v.status,resolution:v.resolution,kind:v.kind,description:v.description,merchandiseSubtotalToman:v.merchandiseSubtotalToman,reviews};
}
function parsePage<T>(v:unknown,row:(x:unknown)=>T|null):Page<T>|null{
 if(!record(v)||!Array.isArray(v.items)||!int(v.page)||v.page<1||!int(v.pageSize)||v.pageSize<1||typeof v.hasMore!=="boolean")return null;
 const items=v.items.map(row);if(items.some(x=>x===null))return null;
 return {items:items as T[],page:v.page,pageSize:v.pageSize,hasMore:v.hasMore};
}
function labelStatus(v:string){return ({reconciliation_required:"نیازمند تطبیق",approved:"تأییدشده",rejected:"ردشده",closed:"بسته‌شده",referred_for_refund_review:"ارجاع برای بررسی بازپرداخت"} as Record<string,string>)[v]??v;}
async function responseJson(response:Response):Promise<unknown>{try{return await response.json();}catch{return null;}}
function errorLabel(state:Load,status?:number){if(state==="unauthorized"||status===401||status===403)return "این صفحه فقط برای مسئولان مالی مجاز است.";return "دریافت اطلاعات ناموفق بود. اتصال را بررسی و دوباره تلاش کنید.";}

export function AdminFinanceOperationsLive(){
 const [mode,setMode]=useState<Mode>("payments"),[page,setPage]=useState(1),[load,setLoad]=useState<Load>("loading");
 const [payments,setPayments]=useState<Page<PaymentRow>|null>(null),[refunds,setRefunds]=useState<Page<RefundRow>|null>(null);
 const [events,setEvents]=useState<Record<string,EventPage>>({}),[busy,setBusy]=useState<string|null>(null),[notice,setNotice]=useState("");
 const [decision,setDecision]=useState<Record<string,"approved"|"rejected">>({}),[amount,setAmount]=useState<Record<string,string>>({}),[reason,setReason]=useState<Record<string,string>>({});
 const loadPage=useCallback(async()=>{
  setLoad("loading");setNotice("");
  try{const r=await fetch(mode==="payments"?"/api/admin/payment-reconciliation?page="+page+"&pageSize=20":"/api/admin/refund-reviews?page="+page+"&pageSize=20",{cache:"no-store"});
   if(r.status===401||r.status===403){setLoad("unauthorized");return;}
   if(!r.ok){setLoad("error");return;}
   const data=await responseJson(r);
   if(mode==="payments"){const parsed=parsePage(data,parsePayment);if(!parsed){setLoad("error");return;}setPayments(parsed);setLoad(parsed.items.length?"ready":"empty");}
   else{const parsed=parsePage(data,parseRefund);if(!parsed){setLoad("error");return;}setRefunds(parsed);setLoad(parsed.items.length?"ready":"empty");}
  }catch{setLoad("error");}
 },[mode,page]);
 useEffect(()=>{void loadPage();},[loadPage]);
 const loadEvents=async(id:string)=>{setBusy(id);try{const r=await fetch("/api/admin/payment-reconciliation/"+id+"/events?page=1&pageSize=50",{cache:"no-store"});const data=await responseJson(r);
  if(!r.ok||!record(data)||!Array.isArray(data.items)||!int(data.page)||!int(data.pageSize)||typeof data.hasMore!=="boolean"||!str(data.attemptId)){setNotice("سوابق رویداد دریافت نشد؛ وضعیت ممکن است تغییر کرده باشد.");return;}
  const rows=data.items.map(parseEvent);if(rows.some(x=>x===null)){setNotice("ساختار سابقهٔ پرداخت معتبر نیست.");return;}
  setEvents(curr=>({...curr,[id]:{attemptId:data.attemptId as string,page:data.page as number,pageSize:data.pageSize as number,hasMore:data.hasMore as boolean,items:rows as ReconcileEvent[]}}));
 }catch{setNotice("سوابق رویداد دریافت نشد.");}finally{setBusy(null);}};
 const submitReview=async(row:RefundRow)=>{
  const choice=decision[row.shipmentId]??"approved",why=(reason[row.shipmentId]??"").trim(),amt=(amount[row.shipmentId]??"").trim();
  if(!why){setNotice("برای ثبت تصمیم، علت را وارد کنید.");return;}
  if(choice==="approved"&&(!/^[1-9][0-9]{0,22}$/.test(amt)||BigInt(amt)>BigInt(row.merchandiseSubtotalToman))){setNotice("مبلغ باید مثبت و حداکثر برابر جمع کالای این مرسوله باشد.");return;}
  const action=choice==="approved"?"تأیید بررسی بازپرداخت":"رد بررسی بازپرداخت";
  if(!window.confirm(action+" برای نسخهٔ "+row.issueVersion+" ثبت شود؟ این کار فقط تصمیم را ثبت می‌کند و وجهی جابه‌جا نمی‌کند."))return;
  setBusy(row.shipmentId);setNotice("");
  try{const body={issueVersion:row.issueVersion,decision:choice,reason:why,...(choice==="approved"?{amountToman:amt}:{})};
   const r=await fetch("/api/admin/refund-reviews/"+row.shipmentId,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
   if(!r.ok){setNotice(r.status===409?"وضعیت پرونده تغییر کرده یا برای این نسخه تصمیمی ثبت شده است. فهرست را تازه‌سازی کنید.":r.status===401||r.status===403?errorLabel("unauthorized"): "ثبت تصمیم انجام نشد. پرونده را تازه‌سازی کنید.");return;}
   setNotice("تصمیم ثبت شد؛ هیچ وجهی جابه‌جا نشده است.");await loadPage();
  }catch{setNotice("ثبت تصمیم انجام نشد.");}finally{setBusy(null);}
 };
 return <main className={styles.page} dir="rtl">
  <header className={styles.header}><div><p className={styles.eyebrow}>نگارین · پنل عملیات</p><h1>مدیریت مالی</h1><p className={styles.description}>صف تطبیق پرداخت و بررسی پرونده‌های ارجاع‌شده برای بازپرداخت</p></div><div className={styles.headerActions}><Link className={styles.refresh} href="/admin/domestic-finance">موقعیت مالی هنرمندان</Link><Link className={styles.refresh} href="/admin/shipment-issues">رسیدگی به مسائل ارسال</Link><button className={styles.refresh} onClick={()=>void loadPage()} disabled={load==="loading"}>تازه‌سازی</button></div></header>
  <nav className={styles.tabs} aria-label="بخش‌های مالی"><button aria-current={mode==="payments"?"page":undefined} onClick={()=>{setMode("payments");setPage(1);}}>تطبیق پرداخت‌ها</button><button aria-current={mode==="refunds"?"page":undefined} onClick={()=>{setMode("refunds");setPage(1);}}>بررسی بازپرداخت</button></nav>
  <section className={styles.notice} role="note">پنل فقط سوابق پرداخت را نمایش می‌دهد و تصمیم بررسی را ثبت می‌کند. اجرای پرداخت یا بازپرداخت و جابه‌جایی وجه در این بخش انجام نمی‌شود.</section>
  {notice&&<section className={styles.notice} role="status">{notice}</section>}
  {load==="loading"&&<section className={styles.panel}>در حال دریافت اطلاعات…</section>}
  {(load==="error"||load==="unauthorized")&&<section className={styles.panel}><p>{errorLabel(load)}</p><button className={styles.refresh} onClick={()=>void loadPage()}>تلاش دوباره</button></section>}
  {load==="empty"&&<section className={styles.panel}>در این صف موردی ثبت نشده است.</section>}
  {load==="ready"&&mode==="payments"&&payments&&<section className={styles.list}>{payments.items.map(row=><article className={styles.card} key={row.id}>
   <div className={styles.cardHead}><div><h2>پرداخت نیازمند تطبیق</h2><p>سفارش <bdi>{row.orderId}</bdi></p></div><span className={styles.badge}>{labelStatus(row.status)}</span></div>
   <dl className={styles.details}><div><dt>مبلغ تلاش پرداخت</dt><dd>{money(row.amountToman)}</dd></div><div><dt>درگاه</dt><dd>{row.provider}</dd></div><div><dt>وضعیت سفارش</dt><dd>{row.order.status} · پرداخت: {row.order.paymentStatus}</dd></div><div><dt>مبلغ نهایی پیش‌فاکتور</dt><dd>{money(row.order.quote?.payableToman??"")}</dd></div><div><dt>رسید</dt><dd>{row.receipt?money(row.receipt.amount)+" · "+row.receipt.unit:"ثبت نشده"}</dd></div><div><dt>آخرین تغییر</dt><dd>{date(row.updatedAt)}</dd></div></dl>
   <h3>آخرین رویدادها</h3><ul className={styles.events}>{row.events.map((ev,i)=><li key={ev.version+"-"+i}><b>{labelStatus(ev.status)}</b> · نسخه {ev.version} · {date(ev.createdAt)}{ev.reason&&<p>{ev.reason}</p>}</li>)}</ul>
   <button className={styles.secondary} disabled={busy===row.id} onClick={()=>void loadEvents(row.id)}>{events[row.id]?"تازه‌سازی سوابق کامل":"نمایش سابقهٔ کامل"}</button>
   {events[row.id]&&<ol className={styles.events}>{events[row.id]?.items.map((ev,i)=><li key={ev.version+"-"+i}><b>{labelStatus(ev.status)}</b> · نسخه {ev.version} · {date(ev.createdAt)}{ev.reason&&<p>{ev.reason}</p>}</li>)}</ol>}
  </article>)}</section>}
  {load==="ready"&&mode==="refunds"&&refunds&&<section className={styles.list}>{refunds.items.map(row=><article className={styles.card} key={row.shipmentId}>
   <div className={styles.cardHead}><div><h2>پروندهٔ بررسی بازپرداخت</h2><p>مرسوله <bdi>{row.shipmentId}</bdi></p></div><span className={styles.badge}>{labelStatus(row.resolution)}</span></div>
   <dl className={styles.details}><div><dt>شماره سفارش</dt><dd><bdi>{row.orderId}</bdi></dd></div><div><dt>نوع مورد</dt><dd>{row.kind}</dd></div><div><dt>نسخهٔ فعلی پرونده</dt><dd>{new Intl.NumberFormat("fa-IR").format(row.issueVersion)}</dd></div><div><dt>حداکثر مبلغ قابل بررسی</dt><dd>{money(row.merchandiseSubtotalToman)}</dd></div></dl>
   <p className={styles.description}>{row.description}</p>
   {row.reviews.length>0&&<div className={styles.history}><h3>تصمیم‌های ثبت‌شده</h3>{row.reviews.map((review,i)=><p key={i}>{review.decision==="approved"?"تأیید شده":"رد شده"} · نسخه {review.issueVersion} · {review.amountToman?money(review.amountToman):"بدون مبلغ"} · {date(review.reviewedAt)}<br/>علت: {review.reason}<br/><strong>وضعیت اجرا: انجام نشده</strong></p>)}</div>}
   {row.reviews.some(x=>x.decision==="approved")?<p className={styles.blocked}>برای این سفارش قبلاً مبلغی جهت بازپرداخت تأیید شده؛ این تصمیم قابل تکرار نیست. اجرای وجه همچنان جداگانه و ثبت‌نشده است.</p>:<div className={styles.form}>
    <label>تصمیم<select value={decision[row.shipmentId]??"approved"} onChange={e=>setDecision(curr=>({...curr,[row.shipmentId]:e.target.value as "approved"|"rejected"}))}><option value="approved">تأیید مبلغ برای بررسی</option><option value="rejected">رد درخواست</option></select></label>
    {(decision[row.shipmentId]??"approved")==="approved"&&<label>مبلغ مورد تأیید (تومان)<input inputMode="numeric" dir="ltr" value={amount[row.shipmentId]??""} onChange={e=>setAmount(curr=>({...curr,[row.shipmentId]:e.target.value.replace(/[^0-9]/g,"")}))} /></label>}
    <label className={styles.reason}>علت تصمیم<textarea maxLength={2000} value={reason[row.shipmentId]??""} onChange={e=>setReason(curr=>({...curr,[row.shipmentId]:e.target.value}))}/></label>
    <button className={styles.submit} disabled={busy===row.shipmentId} onClick={()=>void submitReview(row)}>{busy===row.shipmentId?"در حال ثبت…":"ثبت تصمیم با نسخهٔ فعلی"}</button>
   </div>}
  </article>)}</section>}
  {((mode==="payments"?payments:refunds)?.items.length??0)>0&&<div className={styles.pagination}><button disabled={page<=1||load==="loading"} onClick={()=>setPage(p=>Math.max(1,p-1))}>قبلی</button><span>صفحهٔ {new Intl.NumberFormat("fa-IR").format(page)}</span><button disabled={!(mode==="payments"?payments:refunds)?.hasMore||load==="loading"} onClick={()=>setPage(p=>p+1)}>بعدی</button></div>}
 </main>;
}
