"use client";
import Link from "next/link";
import {useEffect,useMemo,useState} from "react";
import "@fontsource-variable/vazirmatn";
import "@fontsource/material-icons-round";
import {formatToman} from "../corporate-buyer/live-data";
import {advanceArtistPreparation,reportArtistShipment,requestArtistOrder,requestArtistOrders,type ArtistOrder,type ArtistOrderDetail,type ArtistOrderStatus} from "./live-orders-data";
import styles from "./live-orders.module.css";
const labels:Record<ArtistOrderStatus,string>={awaiting_acceptance:"نیاز به اقدام",accepted:"پذیرفته‌شده",preparing:"در حال آماده‌سازی",packaging:"بسته‌بندی",ready_for_dispatch:"آماده ارسال"};
const filters:Array<{id:"all"|ArtistOrderStatus;label:string}>=[{id:"all",label:"همه"},{id:"awaiting_acceptance",label:"نیازمند اقدام"},{id:"accepted",label:"پذیرفته‌شده"},{id:"preparing",label:"آماده‌سازی"},{id:"packaging",label:"بسته‌بندی"},{id:"ready_for_dispatch",label:"آماده ارسال"}];
const digits=new Intl.NumberFormat("fa-IR");
function date(value:string){return new Intl.DateTimeFormat("fa-IR",{day:"numeric",month:"long"}).format(new Date(value));}
function OrderCard({order,onSelect}:{order:ArtistOrder;onSelect:()=>void}){const itemTitle=order.items.length===1?order.items[0]!.title:"سفارش چندمحصولی";const quantity=order.items.reduce((sum,item)=>sum+item.quantity,0);
 return <article className={styles.card}><div className={styles.cardTop}><h2>#{order.orderId.slice(0,8).toUpperCase()}</h2><span className={styles.badge+" "+styles[order.status]}>{labels[order.status]}</span></div>
 <div className={styles.details}><div><div className={styles.buyer}>{itemTitle}</div><div className={styles.date}>{date(order.createdAt)} · {digits.format(quantity)} عدد</div></div><strong className={styles.amount}>{formatToman(order.merchandiseSubtotalToman)}</strong></div>
 <div className={styles.lines}><span>{digits.format(order.items.length)} قلم کالا</span><span>آخرین بروزرسانی: {date(order.updatedAt)}</span></div>
 <button className={styles.openDetails} onClick={onSelect}>جزئیات و ادامه آماده‌سازی</button></article>;
}
function OrderFulfillment({id,onChanged}:{id:string;onChanged:()=>void}){
 const [detail,setDetail]=useState<ArtistOrderDetail|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(""),[retry,setRetry]=useState(0),[busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 const [carrier,setCarrier]=useState(""),[tracking,setTracking]=useState("");
 useEffect(()=>{let active=true;setLoading(true);setError("");setNotice("");
  void requestArtistOrder(id).then(value=>{if(active)setDetail(value);}).catch(reason=>{if(active){setDetail(null);setError(reason instanceof Error?reason.message:"دریافت جزئیات سفارش انجام نشد.");}}).finally(()=>{if(active)setLoading(false);});
  return()=>{active=false;};
 },[id,retry]);
 const next:Partial<Record<ArtistOrderStatus,ArtistOrderStatus>>={awaiting_acceptance:"accepted",accepted:"preparing",preparing:"packaging",packaging:"ready_for_dispatch"};
 const advance=async()=>{if(!detail||busy)return;const target=next[detail.status];if(!target)return;
  if(!window.confirm("وضعیت سفارش به «"+labels[target]+"» تغییر کند؟"))return;
  setBusy(true);setError("");setNotice("");
  try{const updated=await advanceArtistPreparation(id,detail.version,target);setDetail(updated);setNotice("مرحلهٔ آماده‌سازی ثبت شد.");onChanged();}
  catch(reason){setDetail(null);setError(reason instanceof Error?reason.message:"ثبت مرحله ناموفق بود. جزئیات را دوباره دریافت کنید.");}
  finally{setBusy(false);}
 };
 const dispatch=async()=>{if(!detail||busy)return;const name=carrier.trim(),code=tracking.trim();
  if(!name||!code){setError("نام شرکت حمل و کد رهگیری را وارد کنید.");return;}
  if(!window.confirm("اعلام ارسال این سفارش ثبت شود؟ این ثبت، تأیید شرکت حمل یا تحویل کالا نیست."))return;
  setBusy(true);setError("");setNotice("");
  try{const updated=await reportArtistShipment(id,detail.version,name,code);setDetail(updated);setCarrier("");setTracking("");setNotice("اعلام ارسال ثبت شد؛ تحویل یا تأیید شرکت حمل ثبت نشده است.");onChanged();}
  catch(reason){setDetail(null);setError(reason instanceof Error?reason.message:"اعلام ارسال ثبت نشد. ابتدا وضعیت را دوباره دریافت کنید.");}
  finally{setBusy(false);}
 };
 return <section className={styles.fulfillment} aria-label="جزئیات و آماده‌سازی سفارش">
  <header className={styles.fulfillmentHeader}><h3>جزئیات سفارش</h3><button type="button" className={styles.refreshDetails} disabled={loading||busy} onClick={()=>setRetry(x=>x+1)}>تازه‌سازی جزئیات</button></header>
  {loading&&<p role="status">در حال دریافت اطلاعات…</p>}
  {error&&<p className={styles.error} role="alert">{error}</p>}
  {notice&&<p className={styles.notice} role="status">{notice}</p>}
  {detail&&<><div className={styles.fulfillmentGrid}>
   <section><h4>اقلام سفارش</h4>{detail.items.map(item=><p key={item.productId}>{item.title} · {digits.format(item.quantity)} عدد · {formatToman(item.unitPriceToman)}</p>)}</section>
   <section><h4>نشانی ارسال</h4><p>{detail.shippingAddress.recipientName} · <bdi>{detail.shippingAddress.recipientPhone}</bdi></p><p>{detail.shippingAddress.province}، {detail.shippingAddress.city}، کدپستی <bdi>{detail.shippingAddress.postalCode}</bdi></p><p>{detail.shippingAddress.fullAddress}</p></section>
  </div>
  <section className={styles.progress}><h4>آماده‌سازی: {labels[detail.status]}</h4><ol>{(["awaiting_acceptance","accepted","preparing","packaging","ready_for_dispatch"] as ArtistOrderStatus[]).map((step,index)=><li key={step} aria-current={step===detail.status?"step":undefined}><span>{digits.format(index+1)}</span>{labels[step]}</li>)}</ol>
   {next[detail.status]&&<button type="button" disabled={busy} onClick={()=>void advance()}>{busy?"در حال ثبت…":"ثبت مرحلهٔ بعد: "+labels[next[detail.status]!]}</button>}
  </section>
  <section className={styles.history}><h4>تاریخچه آماده‌سازی</h4>{detail.history.length===0?<p>هنوز تغییری ثبت نشده است.</p>:<ol>{detail.history.map(event=><li key={event.version}>{labels[event.toStatus]} · نسخه {digits.format(event.version)} · {date(event.createdAt)}</li>)}</ol>}</section>
  {detail.shipment?<section className={styles.shipment}><h4>اعلام ارسال</h4><p>{detail.shipment.carrierName} · کد رهگیری <bdi>{detail.shipment.trackingCode}</bdi></p><p>ثبت: {date(detail.shipment.reportedAt)} · تأیید شرکت حمل انجام نشده است.</p><p>{detail.shipment.receipt?"مشتری دریافت مرسوله را تأیید کرده است.":"تأیید دریافت مشتری ثبت نشده است."}</p>{detail.shipment.issue&&<div><strong>گزارش مشتری: {detail.shipment.issue.kind}</strong><p>{detail.shipment.issue.description}</p><p>وضعیت رسیدگی: {detail.shipment.issue.status==="open"?"باز":detail.shipment.issue.status==="in_review"?"در حال بررسی":"بسته‌شده"}</p>{detail.shipment.issue.resolutionSummary&&<p>{detail.shipment.issue.resolutionSummary}</p>}</div>}</section>
   :detail.status==="ready_for_dispatch"?<form className={styles.shipmentForm} onSubmit={e=>{e.preventDefault();void dispatch();}}><h4>ثبت اعلام ارسال</h4><p>این گزارش فقط اعلام هنرمند است و تأیید شرکت حمل یا تحویل مشتری محسوب نمی‌شود.</p><label>نام شرکت حمل<input value={carrier} onChange={e=>setCarrier(e.target.value)} maxLength={100} disabled={busy} required /></label><label>کد رهگیری<input value={tracking} onChange={e=>setTracking(e.target.value)} maxLength={100} disabled={busy} dir="ltr" inputMode="text" required /></label><button disabled={busy}>{busy?"در حال ثبت…":"ثبت اعلام ارسال"}</button></form>:null}
  </>}
 </section>;
}

function Navigation(){return <nav className={styles.navigation} aria-label="منوی هنرمند">
 <Link href="/artist-mobile/products"><span className={styles.icon}>inventory_2</span>محصولات</Link><Link href="/artist/storefront-editor"><span className={styles.icon}>storefront</span>غرفه</Link><Link href="/artist/stories"><span className={styles.icon}>movie</span>روایت‌ها</Link><Link href="/artist-mobile/orders" aria-current="page"><span className={styles.icon}>shopping_bag</span>سفارش‌ها</Link><Link href="/artist-mobile/finance"><span className={styles.icon}>account_balance_wallet</span>مالی</Link>
 </nav>;}
export function ArtistOrdersLive(){
 const [orders,setOrders]=useState<ArtistOrder[]|null>(null),[page,setPage]=useState(1),[hasMore,setHasMore]=useState(false);
 const [filter,setFilter]=useState<"all"|ArtistOrderStatus>("all"),[error,setError]=useState(""),[retry,setRetry]=useState(0),[loadingMore,setLoadingMore]=useState(false);\n const [selected,setSelected]=useState<string|null>(null);
 useEffect(()=>{const controller=new AbortController();setOrders(null);setError("");setPage(1);
  void requestArtistOrders(1,controller.signal).then(result=>{if(!controller.signal.aborted){setOrders(result.items);setHasMore(result.hasMore);}}).catch(e=>{if(!controller.signal.aborted)setError(e instanceof Error?e.message:"دریافت سفارش‌ها انجام نشد.");});
  return()=>controller.abort();
 },[retry]);
 const counts=useMemo(()=>({action:orders?.filter(o=>o.status==="awaiting_acceptance").length??0,preparing:orders?.filter(o=>o.status==="preparing"||o.status==="packaging").length??0,dispatch:orders?.filter(o=>o.status==="ready_for_dispatch").length??0}),[orders]);
 const visible=orders?.filter(o=>filter==="all"||o.status===filter)??[];
 async function more(){if(loadingMore||!hasMore)return;setLoadingMore(true);setError("");try{const result=await requestArtistOrders(page+1);setOrders(old=>[...(old??[]),...result.items]);setPage(result.page);setHasMore(result.hasMore);}catch(e){setError(e instanceof Error?e.message:"دریافت صفحه بعد انجام نشد.");}finally{setLoadingMore(false);}}
 return <main className={styles.page} dir="rtl" lang="fa" data-node-id="847:87"><header className={styles.header}><h1>سفارش‌ها</h1><p>مدیریت سفارش‌های فروشگاه</p></header><section className={styles.workspace}>
 {orders&&<div className={styles.summary}><div className={styles.metric}><small>نیاز به اقدام · در این صفحه</small><strong>{digits.format(counts.action)} سفارش</strong></div><div className={styles.metric}><small>در حال آماده‌سازی · در این صفحه</small><strong>{digits.format(counts.preparing)} سفارش</strong></div><div className={styles.metric}><small>آماده ارسال · در این صفحه</small><strong>{digits.format(counts.dispatch)} سفارش</strong></div></div>}
 <div className={styles.filters} role="group" aria-label="فیلتر سفارش‌ها">{filters.map(item=><button key={item.id} aria-pressed={filter===item.id} onClick={()=>setFilter(item.id)}>{item.label}</button>)}</div>
 {error&&<section className={styles.state} role="alert"><p>{error}</p><button onClick={()=>setRetry(n=>n+1)}>دریافت دوباره</button></section>}
 {orders===null&&!error&&<p className={styles.state} role="status">در حال دریافت سفارش‌ها…</p>}
 {orders&&visible.length===0&&<p className={styles.state}>سفارشی در این وضعیت وجود ندارد.</p>}
 {orders&&visible.length>0&&<section className={styles.cards} aria-label="فهرست سفارش‌های هنرمند">{visible.map(order=><OrderCard key={order.orderId} order={order} onSelect={()=>setSelected(selected===order.orderId?null:order.orderId)}/>)}</section>}{selected&&<OrderFulfillment key={selected} id={selected} onChanged={()=>setRetry(n=>n+1)}/>}
 {hasMore&&<button className={styles.more} disabled={loadingMore} onClick={()=>void more()}>{loadingMore?"در حال دریافت…":"نمایش سفارش‌های بیشتر"}</button>}
 </section><Navigation/></main>;
}