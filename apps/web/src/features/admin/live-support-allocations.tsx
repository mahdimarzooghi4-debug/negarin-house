"use client";

import {useCallback,useEffect,useState} from "react";
import styles from "./live-support-review.module.css";

type CreditStatus="available"|"reserved"|"consumed";
type EventAction="allocated"|"reserved"|"released"|"consumed"|"reversed";
type ServiceRequest={id:string;title:string;status:string};
type History={version:number;action:EventAction;amountToman:string;actorUserId:string;serviceRequest:ServiceRequest|null;createdAt:string};
type Allocation={id:string;program:{id:string;title:string;source:string};relationship:{id:string;eligible:boolean;artistUserId:string};amountToman:string;rulesSnapshot:string;status:CreditStatus;version:number;currentServiceRequest:ServiceRequest|null;createdAt:string;history:History[]};
type Page={items:Allocation[];page:number;pageSize:number;hasMore:boolean};
type State="loading"|"ready"|"empty"|"unauthorized"|"missing"|"error";

function record(v:unknown):v is Record<string,unknown>{return !!v&&typeof v==="object"&&!Array.isArray(v);}
function iso(v:unknown):v is string{return typeof v==="string"&&Number.isFinite(new Date(v).getTime())&&new Date(v).toISOString()===v;}
function natural(v:unknown):v is number{return typeof v==="number"&&Number.isSafeInteger(v)&&v>=0;}
function amount(v:unknown):v is string{return typeof v==="string"&&/^(0|[1-9][0-9]*)$/.test(v);}
function serviceRequest(v:unknown):ServiceRequest|null|undefined{
 if(v===null)return null;
 if(!record(v)||typeof v.id!=="string"||typeof v.title!=="string"||typeof v.status!=="string")return undefined;
 return {id:v.id,title:v.title,status:v.status};
}
function parseAllocation(v:unknown):Allocation|null{
 if(!record(v)||typeof v.id!=="string"||!record(v.program)||typeof v.program.id!=="string"||typeof v.program.title!=="string"||
   typeof v.program.source!=="string"||!record(v.relationship)||typeof v.relationship.id!=="string"||typeof v.relationship.artistUserId!=="string"||
   typeof v.relationship.eligible!=="boolean"||!amount(v.amountToman)||typeof v.rulesSnapshot!=="string"||
   !["available","reserved","consumed"].includes(String(v.status))||!natural(v.version)||!iso(v.createdAt)||!Array.isArray(v.history))return null;
 const current=serviceRequest(v.currentServiceRequest);if(current===undefined)return null;
 const history:History[]=[];
 for(const raw of v.history){
  if(!record(raw)||!natural(raw.version)||!["allocated","reserved","released","consumed","reversed"].includes(String(raw.action))||
    !amount(raw.amountToman)||typeof raw.actorUserId!=="string"||!iso(raw.createdAt))return null;
  const related=serviceRequest(raw.serviceRequest);if(related===undefined)return null;
  history.push({version:raw.version,action:raw.action as EventAction,amountToman:raw.amountToman,actorUserId:raw.actorUserId,serviceRequest:related,createdAt:raw.createdAt});
 }
 return {id:v.id,program:{id:v.program.id,title:v.program.title,source:v.program.source},relationship:{id:v.relationship.id,eligible:v.relationship.eligible,artistUserId:v.relationship.artistUserId},amountToman:v.amountToman,rulesSnapshot:v.rulesSnapshot,status:v.status as CreditStatus,version:v.version,currentServiceRequest:current,createdAt:v.createdAt,history};
}
function parsePage(v:unknown):Page|null{
 if(!record(v)||!Array.isArray(v.items)||!natural(v.page)||!natural(v.pageSize)||typeof v.hasMore!=="boolean")return null;
 const items=v.items.map(parseAllocation);if(items.some(x=>x===null))return null;
 return {items:items as Allocation[],page:v.page,pageSize:v.pageSize,hasMore:v.hasMore};
}
const faNumber=(x:number|string)=>{try{return new Intl.NumberFormat("fa-IR").format(typeof x==="string"?BigInt(x):x);}catch{return "—";}};
const faDate=(x:string)=>new Intl.DateTimeFormat("fa-IR-u-ca-persian",{dateStyle:"medium",timeStyle:"short"}).format(new Date(x));
const statusLabel:Record<CreditStatus,string>={available:"قابل استفاده",reserved:"رزروشده",consumed:"مصرف‌شده"};
const actionLabel:Record<EventAction,string>={allocated:"تخصیص",reserved:"رزرو",released:"آزادسازی",consumed:"مصرف",reversed:"برگشت"};
const sourceLabel=(source:string)=>source==="supporting_organization"?"سازمان حامی":source==="negarin_csr"?"حمایت نگارین":"منبع دیگر";

export function AdminSupportAllocationsLive({id=""}:{id?:string}){
 const [items,setItems]=useState<Allocation[]>([]);
 const [allocation,setAllocation]=useState<Allocation|null>(null);
 const [page,setPage]=useState(1);
 const [hasMore,setHasMore]=useState(false);
 const [state,setState]=useState<State>("loading");
 const [reload,setReload]=useState(0);
 const load=useCallback(async()=>{
  setState("loading");
  try{
   const url=id?"/api/admin/support-allocations/"+id:"/api/admin/support-allocations?page="+page+"&pageSize=20";
   const response=await fetch(url,{cache:"no-store"});
   if(response.status===401||response.status===403){setState("unauthorized");return;}
   if(response.status===404){setState("missing");return;}
   if(!response.ok){setState("error");return;}
   const body:unknown=await response.json();
   if(id){const parsed=parseAllocation(body);if(!parsed){setState("error");return;}setAllocation(parsed);setState("ready");}
   else{const parsed=parsePage(body);if(!parsed){setState("error");return;}setItems(parsed.items);setHasMore(parsed.hasMore);setState(parsed.items.length?"ready":"empty");}
  }catch{setState("error");}
 },[id,page,reload]);
 useEffect(()=>{void load();},[load]);
 return <main className={styles.page} dir="rtl" lang="fa-IR">
  <header className={styles.header}><div><p className={styles.eyebrow}>خانه نگارین / مدیر</p><h1>{id?"جزئیات تخصیص حمایتی":"بررسی تخصیص‌های حمایتی"}</h1><p className={styles.description}>مشاهدهٔ سوابق فقط با دسترسی حوزهٔ هنرمندان؛ این صفحه هیچ تغییر مالی ثبت نمی‌کند.</p></div><nav className={styles.nav}><a href="/admin/support-referrals">بررسی ارجاع‌ها</a><a href="/admin/support-allocations">تخصیص‌ها</a><a href="/admin/support-report">گزارش حمایت</a></nav></header>
  {state==="loading"&&<p className={styles.notice} role="status">در حال دریافت سوابق…</p>}
  {state==="unauthorized"&&<p className={styles.notice} role="alert">نشست معتبر با دسترسی حوزهٔ هنرمندان لازم است.</p>}
  {state==="missing"&&<p className={styles.notice} role="alert">تخصیص پیدا نشد یا دسترسی لازم وجود ندارد.</p>}
  {state==="error"&&<section className={styles.notice} role="alert"><p>دریافت اطلاعات ناموفق بود.</p><button onClick={()=>setReload(n=>n+1)}>تلاش دوباره</button></section>}
  {state==="empty"&&<p className={styles.notice}>تخصیصی برای نمایش وجود ندارد.</p>}
  {!id&&state==="ready"&&<section className={styles.panel}><h2>تخصیص‌های حمایتی</h2><div className={styles.tableWrap}><table><thead><tr><th>برنامه</th><th>منبع</th><th>مبلغ</th><th>وضعیت</th><th>رابطهٔ حمایتی</th><th>ثبت‌شده در</th><th>جزئیات</th></tr></thead><tbody>{items.map(x=><tr key={x.id}><td>{x.program.title}</td><td>{sourceLabel(x.program.source)}</td><td>{faNumber(x.amountToman)} تومان</td><td>{statusLabel[x.status]}</td><td>{x.relationship.eligible?"واجد شرایط":"در انتظار تأیید"}</td><td>{faDate(x.createdAt)}</td><td><a href={"/admin/support-allocations?id="+x.id}>مشاهده</a></td></tr>)}</tbody></table></div><div className={styles.pagination}><button disabled={page<=1} onClick={()=>setPage(n=>Math.max(1,n-1))}>قبلی</button><span>صفحهٔ {faNumber(page)}</span><button disabled={!hasMore} onClick={()=>setPage(n=>n+1)}>بعدی</button></div></section>}
  {id&&allocation&&state==="ready"&&<div className={styles.content}>
   <section className={styles.panel}><h2>{allocation.program.title} · {statusLabel[allocation.status]}</h2><dl className={styles.details}><div><dt>مبلغ تخصیص</dt><dd>{faNumber(allocation.amountToman)} تومان</dd></div><div><dt>منبع</dt><dd>{sourceLabel(allocation.program.source)}</dd></div><div><dt>شناسه تخصیص</dt><dd>{allocation.id}</dd></div><div><dt>شناسه رابطه</dt><dd>{allocation.relationship.id}</dd></div><div><dt>ثبت‌شده در</dt><dd>{faDate(allocation.createdAt)}</dd></div><div><dt>درخواست خدمت جاری</dt><dd>{allocation.currentServiceRequest?.title??"ندارد"}</dd></div></dl><h3>قواعد ثبت‌شده هنگام تخصیص</h3><p className={styles.description}>{allocation.rulesSnapshot}</p></section>
   <section className={styles.panel}><h2>تاریخچهٔ تغییرات اعتبار</h2><div className={styles.tableWrap}><table><thead><tr><th>نسخه</th><th>رویداد</th><th>مبلغ</th><th>ثبت‌کننده</th><th>درخواست خدمت</th><th>زمان</th></tr></thead><tbody>{allocation.history.map((event,index)=><tr key={event.version+"-"+index}><td>{faNumber(event.version)}</td><td>{actionLabel[event.action]}</td><td>{faNumber(event.amountToman)} تومان</td><td>{event.actorUserId}</td><td>{event.serviceRequest?.title??"—"}</td><td>{faDate(event.createdAt)}</td></tr>)}</tbody></table></div></section>
   <a href="/admin/support-allocations">بازگشت به فهرست</a>
  </div>}
 </main>;
}
