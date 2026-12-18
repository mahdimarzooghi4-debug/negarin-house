"use client";

import {useCallback,useEffect,useState} from "react";
import Link from "next/link";
import styles from "./live-domestic-finance.module.css";
import { isTraceOrderId, parseDomesticOrderTraceSummary, type DomesticOrderTraceSummary } from "./domestic-order-trace-data";

type Hold="order_not_paid"|"payment_evidence_missing_or_inconsistent"|"customer_receipt_missing"|"shipment_issue_open"|"refund_review_pending"|"approved_refund_not_executed"|"financial_records_inconsistent";
type Position={orderId:string;artistUserId:string;currency:"toman";createdAt:string;paidAt:string|null;preparationStatus:string;customerReceiptConfirmed:boolean;merchandiseSubtotalToman:string;approvedRefundToman:string;remainingMerchandiseToman:string|null;reviewableForSettlementToman:string;commissionToman:"0";shippingAllocationToman:null;recordedRefundExecutedToman:"0";recordedSettledToman:"0";settlementStatus:"blocked"|"awaiting_finance_review";holds:Hold[];items:{productId:string;title:string;quantity:number;unitPriceToman:string}[]};
type Page={page:number;pageSize:number;hasMore:boolean;items:Position[];pageTotals:{merchandiseSubtotalToman:string;approvedRefundToman:string;reviewableForSettlementToman:string}};
type State="loading"|"ready"|"empty"|"unauthorized"|"error";

const holdsLabel:Record<Hold,string>={order_not_paid:"سفارش پرداخت‌نشده",payment_evidence_missing_or_inconsistent:"شواهد پرداخت ناقص یا ناسازگار",customer_receipt_missing:"تأیید دریافت مشتری ثبت نشده",shipment_issue_open:"مسئلهٔ ارسال باز",refund_review_pending:"بررسی بازپرداخت در انتظار",approved_refund_not_executed:"بازپرداخت تأییدشده اما اجرا‌نشده",financial_records_inconsistent:"مغایرت در سوابق مالی"};
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const str=(v:unknown):v is string=>typeof v==="string";
const int=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0;
const decimal=(v:unknown):v is string=>typeof v==="string"&&/^(0|[1-9][0-9]*)$/.test(v);
const iso=(v:unknown):v is string=>typeof v==="string"&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const fmt=(n:string|number)=>{try{return new Intl.NumberFormat("fa-IR").format(typeof n==="string"?BigInt(n):n);}catch{return "—";}};
const money=(n:string)=>fmt(n)+" تومان";
const date=(v:string)=>new Intl.DateTimeFormat("fa-IR-u-ca-persian",{dateStyle:"medium",timeStyle:"short"}).format(new Date(v));
function parsePosition(v:unknown):Position|null{
 if(!record(v)||!str(v.orderId)||!str(v.artistUserId)||v.currency!=="toman"||!iso(v.createdAt)||(v.paidAt!==null&&!iso(v.paidAt))||!str(v.preparationStatus)||typeof v.customerReceiptConfirmed!=="boolean"||
   !decimal(v.merchandiseSubtotalToman)||!decimal(v.approvedRefundToman)||!(v.remainingMerchandiseToman===null||decimal(v.remainingMerchandiseToman))||!decimal(v.reviewableForSettlementToman)||
   v.commissionToman!=="0"||v.shippingAllocationToman!==null||v.recordedRefundExecutedToman!=="0"||v.recordedSettledToman!=="0"||
   !(v.settlementStatus==="blocked"||v.settlementStatus==="awaiting_finance_review")||!Array.isArray(v.holds)||!Array.isArray(v.items))return null;
 if(v.holds.some(x=>typeof x!=="string"||!Object.prototype.hasOwnProperty.call(holdsLabel,x)))return null;
 const items=[];for(const item of v.items){if(!record(item)||!str(item.productId)||!str(item.title)||!int(item.quantity)||item.quantity<1||!decimal(item.unitPriceToman))return null;items.push({productId:item.productId,title:item.title,quantity:item.quantity,unitPriceToman:item.unitPriceToman});}
 return {orderId:v.orderId,artistUserId:v.artistUserId,currency:"toman",createdAt:v.createdAt,paidAt:v.paidAt as string|null,preparationStatus:v.preparationStatus,customerReceiptConfirmed:v.customerReceiptConfirmed,merchandiseSubtotalToman:v.merchandiseSubtotalToman,approvedRefundToman:v.approvedRefundToman,remainingMerchandiseToman:v.remainingMerchandiseToman as string|null,reviewableForSettlementToman:v.reviewableForSettlementToman,commissionToman:"0",shippingAllocationToman:null,recordedRefundExecutedToman:"0",recordedSettledToman:"0",settlementStatus:v.settlementStatus,holds:v.holds as Hold[],items};
}
function parsePage(v:unknown):Page|null{
 if(!record(v)||!Array.isArray(v.items)||!int(v.page)||v.page<1||!int(v.pageSize)||v.pageSize<1||typeof v.hasMore!=="boolean"||!record(v.pageTotals)||!decimal(v.pageTotals.merchandiseSubtotalToman)||!decimal(v.pageTotals.approvedRefundToman)||!decimal(v.pageTotals.reviewableForSettlementToman))return null;
 const items=v.items.map(parsePosition);if(items.some(x=>x===null))return null;
 const rows=items as Position[];
 if(rows.reduce((s,x)=>s+BigInt(x.merchandiseSubtotalToman),0n)!==BigInt(v.pageTotals.merchandiseSubtotalToman)||
 rows.reduce((s,x)=>s+BigInt(x.approvedRefundToman),0n)!==BigInt(v.pageTotals.approvedRefundToman)||
 rows.reduce((s,x)=>s+BigInt(x.reviewableForSettlementToman),0n)!==BigInt(v.pageTotals.reviewableForSettlementToman))return null;
 return {page:v.page,pageSize:v.pageSize,hasMore:v.hasMore,items:rows,pageTotals:{merchandiseSubtotalToman:v.pageTotals.merchandiseSubtotalToman,approvedRefundToman:v.pageTotals.approvedRefundToman,reviewableForSettlementToman:v.pageTotals.reviewableForSettlementToman}};
}

const traceOrderLabels: Record<DomesticOrderTraceSummary["status"], string> = {
 reserved:"رزروشده", cancelled:"لغوشده", expired:"منقضی", placed:"ثبت‌شده"
};
const tracePaymentLabels: Record<DomesticOrderTraceSummary["paymentStatus"], string> = {
 unpaid:"تأیید نشده", paid:"تأیید شده", reconciliation_required:"نیازمند تطبیق"
};
function DomesticOrderTrace({orderId}:{orderId:string}){
 const [requestNumber,setRequestNumber]=useState(0),[busy,setBusy]=useState(false),[summary,setSummary]=useState<DomesticOrderTraceSummary|null>(null),[error,setError]=useState("");
 useEffect(()=>{
  if(!requestNumber||!isTraceOrderId(orderId)) return;
  const controller=new AbortController();
  setSummary(null);setError("");setBusy(true);
  void fetch("/api/admin/orders/"+orderId.toLowerCase()+"/trace",{cache:"no-store",signal:controller.signal})
   .then(async response=>{
    if(response.status===401||response.status===403) throw Error("مشاهدهٔ ردپای سفارش به دسترسی حوزهٔ سفارش‌ها نیاز دارد.");
    if(response.status===404) throw Error("ردپای این سفارش در دسترس نیست.");
    if(!response.ok) throw Error("دریافت ردپای سفارش ممکن نشد.");
    const result=parseDomesticOrderTraceSummary(await response.json(),orderId);
    if(!result) throw Error("ردپای این سفارش در دسترس نیست.");
    if(!controller.signal.aborted)setSummary(result);
   }).catch((cause:unknown)=>{if(!controller.signal.aborted)setError(cause instanceof Error?cause.message:"دریافت ردپای سفارش ممکن نشد.");})
   .finally(()=>{if(!controller.signal.aborted)setBusy(false);});
  return ()=>controller.abort();
 },[orderId,requestNumber]);
 return <section className={styles.items} aria-label="ردپای عملیاتی همین سفارش">
  <button type="button" className={styles.secondary} disabled={busy} onClick={()=>setRequestNumber(n=>n+1)}>
   {busy?"در حال دریافت ردپا…":summary?"تازه‌سازی ردپای سفارش":"مشاهدهٔ ردپای سفارش"}
  </button>
  {error&&<p role="status">{error}</p>}
  {summary&&<dl className={styles.details}>
   <div><dt>وضعیت سفارش</dt><dd>{traceOrderLabels[summary.status]}</dd></div>
   <div><dt>وضعیت پرداخت</dt><dd>{tracePaymentLabels[summary.paymentStatus]}</dd></div>
   <div><dt>گروه‌های آماده‌سازی</dt><dd>{fmt(summary.artistGroups)}</dd></div>
   <div><dt>اعلام ارسال توسط هنرمند</dt><dd>{fmt(summary.dispatchReports)}</dd></div>
   <div><dt>تأیید دریافت توسط مشتری</dt><dd>{fmt(summary.customerReceipts)}</dd></div>
   <div><dt>مسئلهٔ ارسالِ بسته‌نشده</dt><dd>{fmt(summary.unresolvedIssues)}</dd></div>
  </dl>}
 </section>;
}

export function AdminDomesticFinanceLive(){
 const [page,setPage]=useState(1),[filter,setFilter]=useState(""),[activeFilter,setActiveFilter]=useState(""),[data,setData]=useState<Page|null>(null),[state,setState]=useState<State>("loading");
 const [expanded,setExpanded]=useState<string|null>(null),[details,setDetails]=useState<Record<string,Position>>({}),[detailBusy,setDetailBusy]=useState<string|null>(null),[message,setMessage]=useState("");
 const load=useCallback(async()=>{
  setState(current=>current==="ready"?"ready":"loading");setMessage("");
  const q=new URLSearchParams({page:String(page)});if(activeFilter)q.set("artistUserId",activeFilter);
  try{const r=await fetch("/api/admin/domestic-finance/orders?"+q.toString(),{cache:"no-store"});
   if(r.status===401||r.status===403){setState("unauthorized");return;}if(!r.ok){setState("error");return;}
   const result=parsePage(await r.json());if(!result){setState("error");return;}setData(result);setState(result.items.length?"ready":"empty");
  }catch{setState("error");}
 },[page,activeFilter]);
 useEffect(()=>{void load();},[load]);
 const applyFilter=()=>{const v=filter.trim();if(v&&!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v)){setMessage("شناسهٔ هنرمند باید UUID معتبر باشد.");return;}setMessage("");setActiveFilter(v.toLowerCase());setPage(1);};
 const toggleDetails=async(row:Position)=>{
  const key=row.orderId+":"+row.artistUserId;
  if(expanded===key){setExpanded(null);return;}setExpanded(key);
  if(details[key])return;
  setDetailBusy(key);
  try{const r=await fetch("/api/admin/domestic-finance/orders/"+row.orderId+"/artists/"+row.artistUserId,{cache:"no-store"});
   if(!r.ok){setMessage(r.status===401||r.status===403?"دسترسی مالی برای مشاهدهٔ جزئیات مجاز نیست.":"جزئیات دریافت نشد؛ فهرست را تازه‌سازی کنید.");return;}
   const d=parsePosition(await r.json());if(!d||d.orderId!==row.orderId||d.artistUserId!==row.artistUserId){setMessage("ساختار جزئیات مالی معتبر نیست.");return;}setDetails(curr=>({...curr,[key]:d}));
  }catch{setMessage("دریافت جزئیات ناموفق بود.");}finally{setDetailBusy(null);}
 };
 return <main className={styles.page} dir="rtl">
  <header className={styles.header}><div><p className={styles.eyebrow}>نگارین · پنل عملیات</p><h1>موقعیت مالی هنرمندان</h1><p className={styles.description}>نمای محاسباتی و فقط‌خواندنی برای بررسی مالی سفارش‌های داخلی</p></div><Link className={styles.back} href="/admin/finance">بازگشت به عملیات مالی</Link></header>
  <section className={styles.notice}>این ارقام ماندهٔ بانکی یا مجوز پرداخت نیستند. «قابل بررسی برای تسویه» فقط یک شاخص بررسی است؛ تسویه و بازپرداخت اجراشده در این سامانه ثبت نمی‌شوند. کارمزد فروش هنرمند صفر است و هزینهٔ ارسال تخصیص داده نمی‌شود.</section>
  {message&&<section className={styles.notice} role="status">{message}</section>}
  <section className={styles.panel}><div className={styles.toolbar}><label>فیلتر شناسهٔ هنرمند (اختیاری)<input value={filter} onChange={e=>setFilter(e.target.value)} placeholder="UUID هنرمند" dir="ltr"/></label><button className={styles.button} onClick={applyFilter}>اعمال فیلتر</button><button className={styles.secondary} onClick={()=>void load()} disabled={state==="loading"}>تازه‌سازی</button><span>جمع‌ها فقط برای همین صفحه هستند.</span></div></section>
  {state==="loading"&&<section className={styles.panel}>در حال دریافت موقعیت‌های مالی…</section>}
  {state==="unauthorized"&&<section className={styles.panel}>این اطلاعات فقط برای کارکنان مجاز حوزهٔ مالی قابل مشاهده است.</section>}
  {state==="error"&&<section className={styles.panel} role="alert">دریافت موقعیت‌های مالی ناموفق بود.<button className={styles.secondary} onClick={()=>void load()}>تلاش دوباره</button></section>}
  {state==="empty"&&<section className={styles.panel}>سفارش مالی واجد شرایطی در این فیلتر پیدا نشد.</section>}
  {data&&data.items.length>0&&<><section className={styles.totals}><div><span>جمع کالای صفحه</span><strong>{money(data.pageTotals.merchandiseSubtotalToman)}</strong></div><div><span>بازپرداخت‌های تأییدشده</span><strong>{money(data.pageTotals.approvedRefundToman)}</strong></div><div><span>قابل بررسی برای تسویه در همین صفحه</span><strong>{money(data.pageTotals.reviewableForSettlementToman)}</strong></div></section>
   <section className={styles.list}>{data.items.map(row=>{const key=row.orderId+":"+row.artistUserId,detail=details[key];return <article className={styles.card} key={key}>
    <div className={styles.cardHead}><div><h2>سفارش <bdi>{row.orderId}</bdi></h2><p>هنرمند <bdi>{row.artistUserId}</bdi></p></div><span className={row.settlementStatus==="blocked"?styles.badgeDanger:styles.badge}>{row.settlementStatus==="blocked"?"دارای مانع":"در انتظار بررسی مالی"}</span></div>
    <dl className={styles.details}><div><dt>ثبت سفارش / پرداخت</dt><dd>{date(row.createdAt)}{row.paidAt?" · پرداخت: "+date(row.paidAt):""}</dd></div><div><dt>وضعیت آماده‌سازی</dt><dd>{row.preparationStatus}</dd></div><div><dt>جمع کالای snapshot</dt><dd>{money(row.merchandiseSubtotalToman)}</dd></div><div><dt>بازپرداخت تأییدشده</dt><dd>{money(row.approvedRefundToman)}</dd></div><div><dt>ماندهٔ کالای محاسباتی</dt><dd>{row.remainingMerchandiseToman===null?"ناسازگار":money(row.remainingMerchandiseToman)}</dd></div><div><dt>قابل بررسی برای تسویه</dt><dd>{money(row.reviewableForSettlementToman)}</dd></div><div><dt>تأیید دریافت مشتری</dt><dd>{row.customerReceiptConfirmed?"ثبت شده":"ثبت نشده"}</dd></div><div><dt>کارمزد / تسویهٔ ثبت‌شده</dt><dd>۰ تومان / {money(row.recordedSettledToman)}</dd></div></dl>
    {row.holds.length>0&&<ul className={styles.holds}>{row.holds.map(h=><li key={h}>{holdsLabel[h]}</li>)}</ul>}
    <button className={styles.secondary} disabled={detailBusy===key} onClick={()=>void toggleDetails(row)}>{detailBusy===key?"در حال دریافت…":expanded===key?"بستن اقلام سفارش":"مشاهدهٔ اقلام و جزئیات"}</button>
    {expanded===key&&detail&&<div className={styles.items}><h3>اقلام snapshot سفارش</h3><div className={styles.tableWrap}><table><thead><tr><th>کالا</th><th>تعداد</th><th>قیمت واحد</th></tr></thead><tbody>{detail.items.map(item=><tr key={item.productId}><td>{item.title}<small><bdi>{item.productId}</bdi></small></td><td>{fmt(item.quantity)}</td><td>{money(item.unitPriceToman)}</td></tr>)}</tbody></table></div><DomesticOrderTrace key={row.orderId} orderId={row.orderId}/></div>}
   </article>})}</section>
   <div className={styles.pagination}><button disabled={page<=1||state==="loading"} onClick={()=>setPage(p=>Math.max(1,p-1))}>قبلی</button><span>صفحهٔ {fmt(page)}</span><button disabled={!data.hasMore||state==="loading"} onClick={()=>setPage(p=>p+1)}>بعدی</button></div>
  </>}
 </main>;
}
