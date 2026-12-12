"use client";

import {useCallback,useEffect,useState} from "react";
import Link from "next/link";
import styles from "./live-finance.module.css";

type FinanceHold="order_not_paid"|"payment_evidence_missing_or_inconsistent"|"customer_receipt_missing"|"shipment_issue_open"|"refund_review_pending"|"approved_refund_not_executed"|"financial_records_inconsistent";
type PreparationStatus="awaiting_acceptance"|"accepted"|"preparing"|"packaging"|"ready_for_dispatch";
type FinancePosition={
 orderId:string;currency:"toman";createdAt:string;paidAt:string|null;preparationStatus:PreparationStatus;customerReceiptConfirmed:boolean;
 merchandiseSubtotalToman:string;approvedRefundToman:string;remainingMerchandiseToman:string|null;reviewableForSettlementToman:string;
 commissionToman:"0";shippingAllocationToman:null;recordedRefundExecutedToman:"0";recordedSettledToman:"0";
 settlementStatus:"blocked"|"awaiting_finance_review";holds:FinanceHold[];
 items:{productId:string;title:string;quantity:number;unitPriceToman:string}[];
};
type FinancePage={page:number;pageSize:number;hasMore:boolean;items:FinancePosition[];pageTotals:{merchandiseSubtotalToman:string;approvedRefundToman:string;reviewableForSettlementToman:string}};
type LoadState="loading"|"ready"|"empty"|"unauthorized"|"missing"|"error";

const holdLabels:Record<FinanceHold,string>={
 order_not_paid:"پرداخت سفارش تأیید نشده است",
 payment_evidence_missing_or_inconsistent:"شواهد پرداخت ناقص یا ناسازگار است",
 customer_receipt_missing:"دریافت مشتری ثبت نشده است",
 shipment_issue_open:"مسئلهٔ ارسال باز است",
 refund_review_pending:"بررسی بازپرداخت در انتظار است",
 approved_refund_not_executed:"بازپرداخت تأیید شده اما اجرای آن ثبت نشده است",
 financial_records_inconsistent:"سوابق مالی ناسازگار است"
};
const preparationLabels:Record<PreparationStatus,string>={awaiting_acceptance:"در انتظار پذیرش",accepted:"پذیرفته‌شده",preparing:"در حال آماده‌سازی",packaging:"بسته‌بندی",ready_for_dispatch:"آمادهٔ ارسال"};
const statusLabel={blocked:"دارای مانع برای بررسی تسویه",awaiting_finance_review:"در انتظار بررسی مالی"};
const record=(v:unknown,keys?:readonly string[]):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v)&&(!keys||(Object.keys(v).length===keys.length&&keys.every(k=>Object.prototype.hasOwnProperty.call(v,k))));
const iso=(v:unknown):v is string=>typeof v==="string"&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const signed=(v:unknown):v is string=>typeof v==="string"&&/^(0|-?[1-9][0-9]*)$/.test(v);
const decimal=(v:unknown):v is string=>typeof v==="string"&&/^(0|[1-9][0-9]*)$/.test(v);
const faNumber=(v:number|string)=>{try{return new Intl.NumberFormat("fa-IR").format(typeof v==="string"?BigInt(v):v);}catch{return "—";}};
const faDate=(v:string)=>new Intl.DateTimeFormat("fa-IR-u-ca-persian",{dateStyle:"medium",timeStyle:"short"}).format(new Date(v));
function parsePosition(v:unknown):FinancePosition|null{
 const keys=["orderId","currency","createdAt","paidAt","preparationStatus","customerReceiptConfirmed","merchandiseSubtotalToman","approvedRefundToman","remainingMerchandiseToman","reviewableForSettlementToman","commissionToman","shippingAllocationToman","recordedRefundExecutedToman","recordedSettledToman","settlementStatus","holds","items"];
 if(!record(v,keys)||typeof v.orderId!=="string"||v.currency!=="toman"||!iso(v.createdAt)||(v.paidAt!==null&&!iso(v.paidAt))||typeof v.customerReceiptConfirmed!=="boolean"||
   !["awaiting_acceptance","accepted","preparing","packaging","ready_for_dispatch"].includes(String(v.preparationStatus))||!signed(v.merchandiseSubtotalToman)||!signed(v.approvedRefundToman)||
   (v.remainingMerchandiseToman!==null&&!decimal(v.remainingMerchandiseToman))||!decimal(v.reviewableForSettlementToman)||v.commissionToman!=="0"||v.shippingAllocationToman!==null||
   v.recordedRefundExecutedToman!=="0"||v.recordedSettledToman!=="0"||!["blocked","awaiting_finance_review"].includes(String(v.settlementStatus))||!Array.isArray(v.holds)||!Array.isArray(v.items))return null;
 const holdSet=Object.keys(holdLabels);
 if(v.holds.some(x=>typeof x!=="string"||!holdSet.includes(x))||new Set(v.holds).size!==v.holds.length)return null;
 const holds=v.holds as FinanceHold[];
 const items:{productId:string;title:string;quantity:number;unitPriceToman:string}[]=[];
 for(const raw of v.items){
  if(!record(raw,["productId","title","quantity","unitPriceToman"])||typeof raw.productId!=="string"||typeof raw.title!=="string"||!raw.title.trim()||typeof raw.quantity!=="number"||!Number.isSafeInteger(raw.quantity)||raw.quantity<1||!signed(raw.unitPriceToman))return null;
  items.push({productId:raw.productId,title:raw.title,quantity:raw.quantity,unitPriceToman:raw.unitPriceToman});
 }
 const merchandise=BigInt(v.merchandiseSubtotalToman),refund=BigInt(v.approvedRefundToman),inconsistent=merchandise<0n||refund<0n||refund>merchandise;
 if(holds.includes("financial_records_inconsistent")!==inconsistent||holds.includes("customer_receipt_missing")===v.customerReceiptConfirmed||
   holds.includes("approved_refund_not_executed")!==(refund>0n)||(inconsistent?v.remainingMerchandiseToman!==null:v.remainingMerchandiseToman!==(merchandise-refund).toString())||
   (holds.length? v.settlementStatus!=="blocked"||v.reviewableForSettlementToman!=="0":v.settlementStatus!=="awaiting_finance_review"||v.remainingMerchandiseToman!==v.reviewableForSettlementToman))return null;
 if(items.reduce((sum,item)=>sum+BigInt(item.unitPriceToman)*BigInt(item.quantity),0n)!==merchandise||new Set(items.map(item=>item.productId.toLowerCase())).size!==items.length)return null;
 return {orderId:v.orderId,currency:"toman",createdAt:v.createdAt,paidAt:v.paidAt,preparationStatus:v.preparationStatus as PreparationStatus,customerReceiptConfirmed:v.customerReceiptConfirmed,
  merchandiseSubtotalToman:v.merchandiseSubtotalToman,approvedRefundToman:v.approvedRefundToman,remainingMerchandiseToman:v.remainingMerchandiseToman,reviewableForSettlementToman:v.reviewableForSettlementToman,
  commissionToman:"0",shippingAllocationToman:null,recordedRefundExecutedToman:"0",recordedSettledToman:"0",settlementStatus:v.settlementStatus as FinancePosition["settlementStatus"],holds,
  items};
}
function parsePage(v:unknown,page:number):FinancePage|null{
 if(!record(v,["page","pageSize","hasMore","items","pageTotals"])||v.page!==page||v.pageSize!==20||typeof v.hasMore!=="boolean"||!Array.isArray(v.items)||v.items.length>20)return null;
 const rawTotals=v.pageTotals;
 if(!record(rawTotals,["merchandiseSubtotalToman","approvedRefundToman","reviewableForSettlementToman"]))return null;
 const merchandiseSubtotalToman=rawTotals.merchandiseSubtotalToman;
 const approvedRefundToman=rawTotals.approvedRefundToman;
 const reviewableForSettlementToman=rawTotals.reviewableForSettlementToman;
 if(!signed(merchandiseSubtotalToman)||!signed(approvedRefundToman)||!decimal(reviewableForSettlementToman))return null;
 const mapped=v.items.map(parsePosition);if(mapped.some(x=>x===null)||new Set((mapped as FinancePosition[]).map(x=>x.orderId.toLowerCase())).size!==mapped.length)return null;
 const items=mapped as FinancePosition[];
 const pageTotals={merchandiseSubtotalToman,approvedRefundToman,reviewableForSettlementToman};
 if((["merchandiseSubtotalToman","approvedRefundToman","reviewableForSettlementToman"] as const).some(k=>items.reduce((sum,item)=>sum+BigInt(item[k]),0n).toString()!==pageTotals[k]))return null;
 if(v.hasMore&&items.length!==20)return null;
 return {page,pageSize:20,hasMore:v.hasMore,items,pageTotals};
}
function Amount({label,value}:{label:string;value:string|null}){return <div className={styles.amount}><span>{label}</span><strong>{value===null?"نامشخص":faNumber(value)+" تومان"}</strong></div>;}
function FinanceCard({position:p}:{position:FinancePosition}){return <article className={styles.card}>
 <div className={styles.cardHead}><div><h2>سفارش {p.orderId.slice(0,8).toUpperCase()}</h2><p>{faDate(p.createdAt)} · {preparationLabels[p.preparationStatus]}</p></div><span className={styles.badge}>{statusLabel[p.settlementStatus]}</span></div>
 <div className={styles.amounts}><Amount label="مبلغ کالاهای هنرمند" value={p.merchandiseSubtotalToman}/><Amount label="بازپرداخت تأییدشده" value={p.approvedRefundToman}/><Amount label="مانده پس از بازپرداخت" value={p.remainingMerchandiseToman}/><Amount label="مبلغ در انتظار بررسی مالی" value={p.reviewableForSettlementToman}/></div>
 <div className={styles.meta}><span>کمیسیون نگارین: ۰ تومان</span><span>دریافت مشتری: {p.customerReceiptConfirmed?"تأیید شده":"ثبت نشده"}</span></div>
 {p.holds.length>0&&<ul className={styles.holds}>{p.holds.map(hold=><li key={hold}>{holdLabels[hold]}</li>)}</ul>}
 <Link className={styles.link} href={"/artist-mobile/finance?id="+p.orderId}>جزئیات صورت‌حساب</Link>
</article>;}

export function ArtistFinanceLive({id=""}:{id?:string}){
 const [page,setPage]=useState(1),[items,setItems]=useState<FinancePosition[]>([]),[totals,setTotals]=useState<FinancePage["pageTotals"]|null>(null),[hasMore,setHasMore]=useState(false),[position,setPosition]=useState<FinancePosition|null>(null);
 const [state,setState]=useState<LoadState>("loading"),[retry,setRetry]=useState(0);
 const load=useCallback(async()=>{
  setState("loading");
  try{
   if(id){
    const response=await fetch("/api/artist/finance/orders/"+id,{cache:"no-store"});
    if(response.status===401||response.status===403){setState("unauthorized");return;}if(response.status===404){setState("missing");return;}if(!response.ok){setState("error");return;}
    const parsed=parsePosition(await response.json());if(!parsed||parsed.orderId!==id){setState("error");return;}setPosition(parsed);setState("ready");return;
   }
   const response=await fetch("/api/artist/finance/orders?page="+page+"&pageSize=20",{cache:"no-store"});
   if(response.status===401||response.status===403){setState("unauthorized");return;}if(!response.ok){setState("error");return;}
   const parsed=parsePage(await response.json(),page);if(!parsed){setState("error");return;}setItems(parsed.items);setTotals(parsed.pageTotals);setHasMore(parsed.hasMore);setState(parsed.items.length?"ready":"empty");
  }catch{setState("error");}
 },[id,page,retry]);
 useEffect(()=>{void load();},[load]);
 return <main className={styles.page} dir="rtl" lang="fa-IR">
  <header className={styles.header}><div><p className={styles.eyebrow}>خانه نگارین / هنرمند / مالی</p><h1>{id?"جزئیات صورت‌حساب سفارش":"صورت‌حساب فروش"}</h1><p className={styles.description}>گزارش فروش و موانع بررسی تسویه بر پایهٔ سوابق سفارش؛ این صفحه موجودی قابل برداشت یا پرداخت را ثبت نمی‌کند.</p></div><nav className={styles.nav}><Link href="/artist-mobile/orders">سفارش‌ها</Link><Link href="/artist-mobile/finance">مالی</Link><Link href="/artist-mobile/products">محصولات</Link></nav></header>
  {state==="loading"&&<p className={styles.notice} role="status">در حال دریافت اطلاعات مالی…</p>}
  {state==="unauthorized"&&<p className={styles.notice} role="alert">برای مشاهدهٔ صورت‌حساب، با نقش هنرمند وارد شوید.</p>}
  {state==="missing"&&<p className={styles.notice} role="alert">سفارش مالی پیدا نشد یا به حساب شما تعلق ندارد.</p>}
  {state==="error"&&<section className={styles.notice} role="alert"><p>دریافت اطلاعات مالی ناموفق بود یا پاسخ معتبر نبود.</p><button onClick={()=>setRetry(n=>n+1)}>تلاش دوباره</button></section>}
  {state==="empty"&&<p className={styles.notice}>سفارش ثبت‌شده‌ای برای صورت‌حساب وجود ندارد.</p>}
  {!id&&state==="ready"&&totals&&<><section className={styles.summary}><p>جمع فقط برای سفارش‌های همین صفحه</p><div className={styles.summaryGrid}><Amount label="مبلغ کالاها" value={totals.merchandiseSubtotalToman}/><Amount label="بازپرداخت تأییدشده" value={totals.approvedRefundToman}/><Amount label="در انتظار بررسی مالی" value={totals.reviewableForSettlementToman}/></div></section><section className={styles.list}>{items.map(item=><FinanceCard key={item.orderId} position={item}/>)}</section><div className={styles.pagination}><button disabled={page<=1} onClick={()=>setPage(n=>Math.max(1,n-1))}>قبلی</button><span>صفحهٔ {faNumber(page)}</span><button disabled={!hasMore} onClick={()=>setPage(n=>n+1)}>بعدی</button></div></>}
  {id&&position&&state==="ready"&&<div className={styles.content}>
   <section className={styles.panel}><h2>سفارش {position.orderId.slice(0,8).toUpperCase()} · {statusLabel[position.settlementStatus]}</h2><dl className={styles.details}><div><dt>شناسه کامل سفارش</dt><dd dir="ltr">{position.orderId}</dd></div><div><dt>زمان ثبت</dt><dd>{faDate(position.createdAt)}</dd></div><div><dt>پرداخت ثبت‌شده</dt><dd>{position.paidAt?faDate(position.paidAt):"ثبت نشده"}</dd></div><div><dt>وضعیت آماده‌سازی</dt><dd>{preparationLabels[position.preparationStatus]}</dd></div><div><dt>دریافت مشتری</dt><dd>{position.customerReceiptConfirmed?"تأییدشده":"ثبت‌نشده"}</dd></div></dl><div className={styles.amounts}><Amount label="مبلغ کالاهای هنرمند" value={position.merchandiseSubtotalToman}/><Amount label="بازپرداخت تأییدشده" value={position.approvedRefundToman}/><Amount label="مانده پس از بازپرداخت" value={position.remainingMerchandiseToman}/><Amount label="مبلغ در انتظار بررسی مالی" value={position.reviewableForSettlementToman}/><Amount label="کمیسیون نگارین" value={position.commissionToman}/></div>
    {position.holds.length>0&&<div><h3>موارد مانع بررسی</h3><ul className={styles.holds}>{position.holds.map(hold=><li key={hold}>{holdLabels[hold]}</li>)}</ul></div>}
    <h3>اقلام سفارش</h3><div className={styles.tableWrap}><table><thead><tr><th>کالا</th><th>تعداد</th><th>قیمت واحد</th></tr></thead><tbody>{position.items.map(item=><tr key={item.productId}><td>{item.title}</td><td>{faNumber(item.quantity)}</td><td>{faNumber(item.unitPriceToman)} تومان</td></tr>)}</tbody></table></div>
    <p className={styles.description}>هزینهٔ ارسال در مبلغ کالا لحاظ نشده است؛ تخصیص آن تعیین نشده. تسویه فقط پس از بررسی مالی ممکن است.</p>
   </section><Link className={styles.link} href="/artist-mobile/finance">بازگشت به صورت‌حساب‌ها</Link>
  </div>}
 </main>;
}
