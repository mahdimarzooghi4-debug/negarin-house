"use client";

import Link from "next/link";
import {useEffect,useState} from "react";
import styles from "./live-product-reviews.module.css";

type Status="draft"|"under_review"|"changes_requested"|"approved"|"published";
type Review={
 id:string;title:string;description:string|null;publicationStatus:Status;imageIds:string[];
 category:string|null;dimensions:string|null;materials:string|null;weight:string|null;color:string|null;
 technique:string|null;careInstructions:string|null;version:number;updatedAt:string;
};
type QueuePage={items:Review[];nextCursor:string|null};
type Event={action:string;fromStatus:string|null;toStatus:string|null;version:number;reason:string|null;createdAt:string};
type Load="loading"|"ready"|"empty"|"unauthorized"|"error";

const idPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const statuses:Record<Status,string>={draft:"پیش‌نویس",under_review:"در انتظار بررسی",changes_requested:"نیازمند اصلاح",approved:"تأییدشده برای انتشار",published:"منتشرشده"};
const actions:Record<string,string>={submit:"ارسال برای بررسی",approve:"تأیید بررسی", "request-changes":"درخواست اصلاح",publish:"انتشار", "content-updated":"به‌روزرسانی محتوا", "images-updated":"به‌روزرسانی تصاویر"};
const date=(v:string)=>new Intl.DateTimeFormat("fa-IR-u-ca-persian",{dateStyle:"medium",timeStyle:"short"}).format(new Date(v));
const number=(v:number)=>new Intl.NumberFormat("fa-IR").format(v);
function record(v:unknown):v is Record<string,unknown>{return !!v&&typeof v==="object"&&!Array.isArray(v);}
function text(v:unknown):v is string{return typeof v==="string";}
function nullableText(v:unknown):v is string|null{return v===null||typeof v==="string";}
function iso(v:unknown):v is string{return typeof v==="string"&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;}
function parseReview(v:unknown):Review|null{
 if(!record(v)||!text(v.id)||!idPattern.test(v.id)||!text(v.title)||!v.title.trim()||
  !nullableText(v.description)||!["draft","under_review","changes_requested","approved","published"].includes(String(v.publicationStatus))||
  !Array.isArray(v.imageIds)||v.imageIds.length>100||v.imageIds.some(x=>!text(x)||!idPattern.test(x))||
  new Set(v.imageIds.map(x=>String(x).toLowerCase())).size!==v.imageIds.length||
  !nullableText(v.category)||!nullableText(v.dimensions)||!nullableText(v.materials)||!nullableText(v.weight)||
  !nullableText(v.color)||!nullableText(v.technique)||!nullableText(v.careInstructions)||
  !Number.isSafeInteger(v.version)||Number(v.version)<0||!iso(v.updatedAt))return null;
 return {id:v.id,title:v.title,description:v.description as string|null,publicationStatus:v.publicationStatus as Status,
  imageIds:v.imageIds as string[],category:v.category as string|null,dimensions:v.dimensions as string|null,
  materials:v.materials as string|null,weight:v.weight as string|null,color:v.color as string|null,
  technique:v.technique as string|null,careInstructions:v.careInstructions as string|null,version:v.version as number,updatedAt:v.updatedAt};
}
function parseQueue(v:unknown):QueuePage|null{
 if(!record(v)||!Array.isArray(v.items)||v.items.length>100||
  !(v.nextCursor===null||typeof v.nextCursor==="string"&&v.nextCursor.length<=512&&/^[A-Za-z0-9_-]+$/.test(v.nextCursor)))return null;
 const rows=v.items.map(parseReview);if(rows.some(x=>x===null))return null;
 return {items:rows as Review[],nextCursor:v.nextCursor as string|null};
}
function parseEvents(v:unknown):Event[]|null{
 if(!Array.isArray(v)||v.length>10000)return null;
 const rows:Event[]=[];
 for(const raw of v){
  if(!record(raw)||!text(raw.action)||!nullableText(raw.fromStatus)||!nullableText(raw.toStatus)||
     !Number.isSafeInteger(raw.version)||Number(raw.version)<0||!nullableText(raw.reason)||!iso(raw.createdAt))return null;
  rows.push({action:raw.action,fromStatus:raw.fromStatus,toStatus:raw.toStatus,version:raw.version as number,reason:raw.reason,createdAt:raw.createdAt});
 }
 return rows;
}
async function readJson(path:string,signal?:AbortSignal):Promise<unknown>{
 const response=await fetch(path,{signal,cache:"no-store"});
 if(!response.ok){const error=new Error(response.status===401||response.status===403?"unauthorized":response.status===404?"missing":"request-failed");throw error;}
 try{return await response.json();}catch{throw new Error("invalid-response");}
}
function displayError(error:unknown){
 if(error instanceof Error&&error.message==="unauthorized")return "این بخش فقط برای مسئولان دارای دسترسی بررسی محصول است.";
 if(error instanceof Error&&error.message==="missing")return "محصول در صف بررسی پیدا نشد.";
 return "دریافت اطلاعات انجام نشد. اتصال را بررسی و دوباره تلاش کنید.";
}

function ProductReviewImage({productId,imageId,index}:{productId:string;imageId:string;index:number}){
 const [url,setUrl]=useState<string|null>(null),[failed,setFailed]=useState(false);
 useEffect(()=>{
  const controller=new AbortController();setUrl(null);setFailed(false);
  void readJson("/api/admin/product-reviews/"+productId+"/images/"+imageId,controller.signal)
   .then(value=>{if(!controller.signal.aborted&&record(value)&&typeof value.url==="string"&&/^https:\/\//.test(value.url))setUrl(value.url);else if(!controller.signal.aborted)setFailed(true);})
   .catch(()=>{if(!controller.signal.aborted)setFailed(true);});
  return()=>controller.abort();
 },[productId,imageId]);
 return <div className={styles.imageCard}><div className={styles.imageFrame}>{url?<img src={url} alt={"تصویر "+number(index+1)} referrerPolicy="no-referrer" onError={()=>setFailed(true)}/>:<span>{failed?"تصویر در دسترس نیست":"در حال دریافت تصویر…"}</span>}</div><p>{index===0?"تصویر روی جلد":"تصویر "+number(index+1)}</p></div>;
}

export function AdminProductReviewsLive({mode,id}:{mode:"queue"|"detail";id?:string}){
 const [load,setLoad]=useState<Load>("loading"),[queue,setQueue]=useState<Review[]|null>(null);
 const [nextCursor,setNextCursor]=useState<string|null>(null),[loadingMore,setLoadingMore]=useState(false);
 const [product,setProduct]=useState<Review|null>(null),[history,setHistory]=useState<Event[]>([]);
 const [reason,setReason]=useState(""),[busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 const [retry,setRetry]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();setLoad("loading");setNotice("");setProduct(null);setQueue(null);setHistory([]);setNextCursor(null);setLoadingMore(false);
  if(mode==="queue"){
   void readJson("/api/admin/product-reviews?limit=50",controller.signal).then(value=>{const parsed=parseQueue(value);if(!parsed)throw new Error("invalid-response");if(controller.signal.aborted)return;setQueue(parsed.items);setNextCursor(parsed.nextCursor);setLoad(parsed.items.length?"ready":"empty");})
    .catch(error=>{if(!controller.signal.aborted)setLoad(error instanceof Error&&error.message==="unauthorized"?"unauthorized":"error");});
  }else if(!id||!idPattern.test(id)){
   setLoad("error");setNotice("شناسهٔ محصول معتبر نیست.");
  }else{
   void Promise.all([readJson("/api/admin/product-reviews/"+id,controller.signal),readJson("/api/admin/product-reviews/"+id+"/history",controller.signal)])
    .then(([raw,events])=>{const parsed=parseReview(raw),parsedEvents=parseEvents(events);if(!parsed||!parsedEvents)throw new Error("invalid-response");if(controller.signal.aborted)return;setProduct(parsed);setHistory(parsedEvents);setLoad("ready");})
    .catch(error=>{if(!controller.signal.aborted){setLoad(error instanceof Error&&error.message==="unauthorized"?"unauthorized":"error");setNotice(displayError(error));}});
  }
  return()=>controller.abort();
 },[mode,id,retry]);
 async function refresh(){setRetry(value=>value+1);}
 async function loadMore(){
  if(!nextCursor||loadingMore||load!=="ready")return;
  setLoadingMore(true);setNotice("");
  try{
   const params=new URLSearchParams({limit:"50",cursor:nextCursor});
   const parsed=parseQueue(await readJson("/api/admin/product-reviews?"+params.toString()));
   if(!parsed||parsed.nextCursor===nextCursor)throw new Error("invalid-response");
   setQueue(current=>{
    const rows=new Map((current??[]).map(row=>[row.id,row]));
    for(const row of parsed.items)rows.set(row.id,row);
    return [...rows.values()];
   });
   setNextCursor(parsed.nextCursor);
  }catch(error){setNotice(displayError(error));}
  finally{setLoadingMore(false);}
 }
 async function decide(action:"approve"|"request-changes"){
  if(!product||busy||product.publicationStatus!=="under_review")return;
  const why=reason.trim();
  if(action==="request-changes"&&(!why||why.length>2000)){setNotice("برای درخواست اصلاح، علت حداکثر ۲۰۰۰ نویسه‌ای لازم است.");return;}
  const prompt=action==="approve"?"بررسی محتوای فعلی تأیید شود؟ این کار محصول را منتشر نمی‌کند و قیمت را تغییر نمی‌دهد.":"درخواست اصلاح با این علت برای هنرمند ثبت شود؟";
  if(!window.confirm(prompt))return;
  setBusy(true);setNotice("");
  try{
   const response=await fetch("/api/admin/product-reviews/"+product.id+"/"+(action==="approve"?"approve":"request-changes"),{
    method:"POST",headers:{"Content-Type":"application/json"},cache:"no-store",
    body:JSON.stringify({version:product.version,...(action==="request-changes"?{reason:why}:{})})
   });
   if(!response.ok){setNotice(response.status===409?"نسخه یا وضعیت محصول تغییر کرده است؛ اطلاعات را تازه‌سازی کنید.":response.status===401||response.status===403?"دسترسی بررسی محصول تأیید نشد.":"ثبت تصمیم انجام نشد.");return;}
   const next=parseReview(await response.json()),events=parseEvents(await readJson("/api/admin/product-reviews/"+product.id+"/history"));
   const expected=action==="approve"?"approved":"changes_requested";
   if(!next||next.id!==product.id||next.publicationStatus!==expected||!events){setNotice("پاسخ ثبت تصمیم معتبر نیست؛ برای اطمینان پرونده را تازه‌سازی کنید.");return;}
   setProduct(next);setHistory(events);setReason("");setNotice(action==="approve"?"تأیید بررسی ثبت شد؛ انتشار همچنان مرحلهٔ جداگانه است.":"درخواست اصلاح برای هنرمند ثبت شد.");
  }catch{setNotice("نتیجهٔ ثبت تصمیم روشن نیست؛ وضعیت را تازه‌سازی کنید.");}
  finally{setBusy(false);}
 }
 return <main className={styles.page} dir="rtl" lang="fa">
  <header className={styles.header}><div><p className={styles.eyebrow}>نگارین · پنل مدیریت</p><h1>{mode==="queue"?"صف بررسی محصولات":"بررسی محصول"}</h1><p className={styles.description}>{mode==="queue"?"محصولات ارسالی هنرمندان برای بررسی انسانی.":"محتوا و تصاویر نسخهٔ ارسال‌شده را بررسی کنید؛ قیمت در این پرونده نمایش داده نمی‌شود."}</p></div><div>{mode==="detail"&&<Link className={styles.back} href="/admin/product-reviews">بازگشت به صف</Link>} <button className={styles.refresh} disabled={load==="loading"||busy} onClick={()=>void refresh()}>تازه‌سازی</button></div></header>
  <section className={styles.notice}>تأیید بررسی به‌تنهایی محصول را منتشر نمی‌کند. قیمت و موجودی در این صفحه قابل مشاهده یا تغییر نیست.</section>
  {notice&&<section role="status" className={styles.notice}>{notice}</section>}
  {load==="loading"&&<section role="status" className={styles.panel}>در حال دریافت پرونده…</section>}
  {(load==="error"||load==="unauthorized")&&<section role="alert" className={styles.panel}>{notice||displayError(new Error(load==="unauthorized"?"unauthorized":"request-failed"))}<button className={styles.refresh} onClick={()=>void refresh()}>تلاش دوباره</button></section>}
  {load==="empty"&&<section className={styles.empty}>در حال حاضر محصولی در انتظار بررسی نیست.</section>}
  {load==="ready"&&mode==="queue"&&queue&&<section className={styles.list} aria-label="محصولات در انتظار بررسی">{queue.map(row=><article className={styles.card} key={row.id}>
   <div className={styles.cardHead}><div><h2>{row.title}</h2><p>{row.category??"دسته ثبت نشده"} · {number(row.imageIds.length)} تصویر · نسخهٔ {number(row.version)}</p></div><span className={styles.badge}>{statuses[row.publicationStatus]}</span></div>
   {row.description&&<p className={styles.descriptionText}>{row.description}</p>}
   <p className={styles.description}>آخرین به‌روزرسانی: {date(row.updatedAt)}</p>
   <Link className={styles.back} href={"/admin/product-review?id="+encodeURIComponent(row.id)}>بازکردن پرونده</Link>
  </article>)}</section>}
  {load==="ready"&&mode==="queue"&&nextCursor&&<div className={styles.actions}><button className={styles.refresh} disabled={loadingMore||busy} onClick={()=>void loadMore()}>{loadingMore?"در حال دریافت…":"بارگذاری موارد بیشتر"}</button></div>}
  {load==="ready"&&mode==="detail"&&product&&<section className={styles.list}>
   <article className={styles.card}>
    <div className={styles.cardHead}><div><h2>{product.title}</h2><p>{product.category??"دسته ثبت نشده"} · نسخهٔ {number(product.version)} · {date(product.updatedAt)}</p></div><span className={styles.badge}>{statuses[product.publicationStatus]}</span></div>
    <h3>توضیحات</h3><p className={styles.descriptionText}>{product.description||"توضیحی ثبت نشده است."}</p>
    <h3>مشخصات محتوایی</h3><dl className={styles.details}>{[["دسته",product.category],["ابعاد",product.dimensions],["مواد",product.materials],["وزن",product.weight],["رنگ",product.color],["تکنیک",product.technique],["روش نگهداری",product.careInstructions]].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value??"ثبت نشده"}</dd></div>)}</dl>
    <h3>گالری تصاویر</h3>{product.imageIds.length?<div className={styles.gallery}>{product.imageIds.map((imageId,index)=><ProductReviewImage key={imageId} productId={product.id} imageId={imageId} index={index}/>)}</div>:<p className={styles.empty}>تصویری برای بررسی ارسال نشده است.</p>}
    <section className={styles.history}><h2>تاریخچهٔ تصمیم و تغییر محتوا</h2>{history.length?<ol>{history.map((event,index)=><li key={event.version+"-"+index}><strong>{actions[event.action]??"رویداد انتشار"}</strong> · نسخهٔ {number(event.version)} · {event.fromStatus?statuses[event.fromStatus as Status]??event.fromStatus:"—"} ← {event.toStatus?statuses[event.toStatus as Status]??event.toStatus:"—"} · {date(event.createdAt)}{event.reason&&<p>علت: {event.reason}</p>}</li>)}</ol>:<p>تاریخچه‌ای ثبت نشده است.</p>}</section>
    {product.publicationStatus==="under_review"?<div className={styles.review}>
     <label>علت درخواست اصلاح<textarea maxLength={2000} value={reason} onChange={event=>setReason(event.target.value)} placeholder="در صورت درخواست اصلاح، توضیح مشخص برای هنرمند بنویسید."/></label>
     <div className={styles.actions}><button className={styles.approve} disabled={busy} onClick={()=>void decide("approve")}>تأیید بررسی</button><button className={styles.request} disabled={busy||!reason.trim()} onClick={()=>void decide("request-changes")}>درخواست اصلاح</button></div>
    </div>:<section className={styles.notice}>این نسخه دیگر در وضعیت انتظار بررسی نیست؛ تصمیم تازه‌ای ثبت نمی‌شود.</section>}
   </article>
  </section>}
 </main>;
}
