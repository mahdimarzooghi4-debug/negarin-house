"use client";

import { useCallback, useEffect, useState } from "react";
import styles from "./live-support-ledger.module.css";

type Mode="relationships"|"allocations";
type Approval={approvedByUserId:string;approvedAt:string};
type Relationship={id:string;programId:string;eligible:boolean;version:number;createdAt:string;sponsorApproval:Approval;negarinApproval:Approval|null};
type History={version:number;action:"allocated"|"reserved"|"released"|"consumed"|"reversed";amountToman:string;createdAt:string;serviceTitle:string|null};
type Allocation={id:string;programTitle:string;amountToman:string;rulesSnapshot:string;status:"available"|"reserved"|"consumed";version:number;createdAt:string;currentServiceTitle:string|null;history:History[]};
type Page<T>={page:number;pageSize:number;hasMore:boolean;items:T[]};
type LoadState="loading"|"ready"|"empty"|"unauthorized"|"missing"|"error";

function record(v:unknown):v is Record<string,unknown>{return !!v&&typeof v==="object"&&!Array.isArray(v);}
function iso(v:unknown):v is string{return typeof v==="string"&&Number.isFinite(new Date(v).getTime())&&new Date(v).toISOString()===v;}
function natural(v:unknown):v is number{return typeof v==="number"&&Number.isSafeInteger(v)&&v>=0;}
function amount(v:unknown):v is string{return typeof v==="string"&&/^(0|[1-9][0-9]*)$/.test(v);}
function parseApproval(v:unknown):Approval|null{
  if(!record(v)||typeof v.approvedByUserId!=="string"||!iso(v.approvedAt))return null;
  return {approvedByUserId:v.approvedByUserId,approvedAt:v.approvedAt};
}
function parseRelationship(v:unknown):Relationship|null{
  if(!record(v)||typeof v.id!=="string"||typeof v.programId!=="string"||typeof v.eligible!=="boolean"||!natural(v.version)||!iso(v.createdAt))return null;
  const sponsor=parseApproval(v.sponsorApproval),negarin=v.negarinApproval===null?null:parseApproval(v.negarinApproval);
  if(!sponsor||(v.negarinApproval!==null&&!negarin))return null;
  return {id:v.id,programId:v.programId,eligible:v.eligible,version:v.version,createdAt:v.createdAt,sponsorApproval:sponsor,negarinApproval:negarin};
}
function parseRelationshipPage(v:unknown):Page<Relationship>|null{
  if(!record(v)||!natural(v.page)||!natural(v.pageSize)||typeof v.hasMore!=="boolean"||!Array.isArray(v.items))return null;
  const items=v.items.map(parseRelationship);if(items.some(x=>x===null))return null;
  return {page:v.page,pageSize:v.pageSize,hasMore:v.hasMore,items:items as Relationship[]};
}
function parseAllocation(v:unknown):Allocation|null{
  if(!record(v)||typeof v.id!=="string"||!record(v.program)||typeof v.program.title!=="string"||!amount(v.amountToman)||
    typeof v.rulesSnapshot!=="string"||!["available","reserved","consumed"].includes(String(v.status))||!natural(v.version)||!iso(v.createdAt)||
    !Array.isArray(v.history))return null;
  const current=v.currentServiceRequest===null?null:record(v.currentServiceRequest)&&typeof v.currentServiceRequest.title==="string"?v.currentServiceRequest.title:undefined;
  if(current===undefined)return null;
  const history:History[]=[];
  for(const entry of v.history){
    if(!record(entry)||!natural(entry.version)||!["allocated","reserved","released","consumed","reversed"].includes(String(entry.action))||!amount(entry.amountToman)||!iso(entry.createdAt))return null;
    const service=entry.serviceRequest===null?null:record(entry.serviceRequest)&&typeof entry.serviceRequest.title==="string"?entry.serviceRequest.title:undefined;
    if(service===undefined)return null;
    history.push({version:entry.version,action:entry.action as History["action"],amountToman:entry.amountToman,createdAt:entry.createdAt,serviceTitle:service});
  }
  return {id:v.id,programTitle:v.program.title,amountToman:v.amountToman,rulesSnapshot:v.rulesSnapshot,status:v.status as Allocation["status"],version:v.version,createdAt:v.createdAt,currentServiceTitle:current,history};
}
function parseAllocationPage(v:unknown):Page<Allocation>|null{
  if(!record(v)||!natural(v.page)||!natural(v.pageSize)||typeof v.hasMore!=="boolean"||!Array.isArray(v.items))return null;
  const items=v.items.map(parseAllocation);if(items.some(x=>x===null))return null;
  return {page:v.page,pageSize:v.pageSize,hasMore:v.hasMore,items:items as Allocation[]};
}
const faNumber=(v:number|string)=>{try{return new Intl.NumberFormat("fa-IR").format(typeof v==="string"?BigInt(v):v);}catch{return "—";}};
const faDate=(v:string)=>new Intl.DateTimeFormat("fa-IR-u-ca-persian",{dateStyle:"medium",timeStyle:"short"}).format(new Date(v));
const allocationStatus:Record<Allocation["status"],string>={available:"قابل استفاده",reserved:"رزروشده",consumed:"مصرف‌شده"};
const actionLabel:Record<History["action"],string>={allocated:"تخصیص",reserved:"رزرو",released:"آزادسازی",consumed:"مصرف",reversed:"برگشت"};

export function ArtistSupportLedgerLive({mode,id=""}:{mode:Mode;id?:string}){
  const [relationships,setRelationships]=useState<Relationship[]>([]);
  const [allocations,setAllocations]=useState<Allocation[]>([]);
  const [relationship,setRelationship]=useState<Relationship|null>(null);
  const [allocation,setAllocation]=useState<Allocation|null>(null);
  const [page,setPage]=useState(1);
  const [hasMore,setHasMore]=useState(false);
  const [state,setState]=useState<LoadState>("loading");
  const [reload,setReload]=useState(0);
  const load=useCallback(async()=>{
    setState("loading");
    try{
      const path=mode==="relationships"?"/api/artist/support-relationships":"/api/artist/support-allocations";
      const response=await fetch(id?path+"/"+id:path+"?page="+page+"&pageSize=20",{cache:"no-store"});
      if(response.status===401||response.status===403){setState("unauthorized");return;}
      if(response.status===404){setState("missing");return;}
      if(!response.ok){setState("error");return;}
      const body:unknown=await response.json();
      if(mode==="relationships"){
        if(id){const parsed=parseRelationship(body);if(!parsed){setState("error");return;}setRelationship(parsed);setState("ready");}
        else {const parsed=parseRelationshipPage(body);if(!parsed){setState("error");return;}setRelationships(parsed.items);setHasMore(parsed.hasMore);setState(parsed.items.length?"ready":"empty");}
      }else{
        if(id){const parsed=parseAllocation(body);if(!parsed){setState("error");return;}setAllocation(parsed);setState("ready");}
        else {const parsed=parseAllocationPage(body);if(!parsed){setState("error");return;}setAllocations(parsed.items);setHasMore(parsed.hasMore);setState(parsed.items.length?"ready":"empty");}
      }
    }catch{setState("error");}
  },[mode,id,page,reload]);
  useEffect(()=>{void load();},[load]);
  const root="/artist/"+(mode==="relationships"?"support-relationships":"support-allocations");
  return <main className={styles.page} dir="rtl" lang="fa-IR">
    <header className={styles.header}><div><p className={styles.eyebrow}>خانه نگارین / هنرمند</p><h1>{mode==="relationships"?"حمایت‌های مرتبط با من":"اعتبارهای حمایتی"}</h1><p className={styles.description}>اطلاعات فقط از پروندهٔ حمایتی همین هنرمند خوانده می‌شود؛ این صفحه امکان برداشت یا انتقال اعتبار ندارد.</p></div><nav className={styles.nav}><a href="/artist/support-report">گزارش حمایت</a><a href="/artist/support-activity">سوابق فعالیت</a><a href="/artist/support-relationships">حمایت‌ها</a><a href="/artist/support-allocations">اعتبارها</a></nav></header>
    {state==="loading"&&<p className={styles.notice} role="status">در حال دریافت اطلاعات…</p>}
    {state==="unauthorized"&&<p className={styles.notice} role="alert">برای مشاهدهٔ این بخش نشست هنرمند لازم است.</p>}
    {state==="missing"&&<p className={styles.notice} role="alert">پرونده پیدا نشد یا به این اطلاعات دسترسی نداری.</p>}
    {state==="error"&&<section className={styles.notice} role="alert"><p>دریافت اطلاعات ناموفق بود.</p><button onClick={()=>setReload(n=>n+1)}>تلاش دوباره</button></section>}
    {state==="empty"&&<p className={styles.notice}>موردی برای نمایش وجود ندارد.</p>}
    {mode==="relationships"&&state==="ready"&&!id&&<section className={styles.panel}><h2>حمایت‌ها و تأییدها</h2><div className={styles.tableWrap}><table><thead><tr><th>شناسه برنامه</th><th>تاریخ پیوند</th><th>تأیید حامی</th><th>تأیید نگارین</th><th>وضعیت</th><th>جزئیات</th></tr></thead><tbody>{relationships.map(x=><tr key={x.id}><td>{x.programId}</td><td>{faDate(x.createdAt)}</td><td>{faDate(x.sponsorApproval.approvedAt)}</td><td>{x.negarinApproval?faDate(x.negarinApproval.approvedAt):"در انتظار"}</td><td>{x.eligible?"واجد شرایط":"در انتظار تأیید نگارین"}</td><td><a href={root+"?id="+x.id}>مشاهده</a></td></tr>)}</tbody></table></div><div className={styles.pagination}><button disabled={page<=1} onClick={()=>setPage(n=>Math.max(1,n-1))}>قبلی</button><span>صفحهٔ {faNumber(page)}</span><button disabled={!hasMore} onClick={()=>setPage(n=>n+1)}>بعدی</button></div></section>}
    {mode==="relationships"&&relationship&&state==="ready"&&<section className={styles.panel}><h2>جزئیات حمایت</h2><dl className={styles.details}><div><dt>شناسه برنامه</dt><dd>{relationship.programId}</dd></div><div><dt>شناسه رابطه</dt><dd>{relationship.id}</dd></div><div><dt>وضعیت</dt><dd>{relationship.eligible?"واجد شرایط":"در انتظار تأیید نگارین"}</dd></div><div><dt>تأیید حامی</dt><dd>{faDate(relationship.sponsorApproval.approvedAt)}</dd></div><div><dt>تأیید نگارین</dt><dd>{relationship.negarinApproval?faDate(relationship.negarinApproval.approvedAt):"در انتظار"}</dd></div></dl><a href={root}>بازگشت به حمایت‌ها</a></section>}
    {mode==="allocations"&&state==="ready"&&!id&&<section className={styles.panel}><h2>تخصیص‌های حمایتی</h2><div className={styles.tableWrap}><table><thead><tr><th>برنامه</th><th>مبلغ تخصیص</th><th>وضعیت</th><th>تاریخ</th><th>جزئیات</th></tr></thead><tbody>{allocations.map(x=><tr key={x.id}><td>{x.programTitle}</td><td>{faNumber(x.amountToman)} تومان</td><td>{allocationStatus[x.status]}</td><td>{faDate(x.createdAt)}</td><td><a href={root+"?id="+x.id}>مشاهده</a></td></tr>)}</tbody></table></div><div className={styles.pagination}><button disabled={page<=1} onClick={()=>setPage(n=>Math.max(1,n-1))}>قبلی</button><span>صفحهٔ {faNumber(page)}</span><button disabled={!hasMore} onClick={()=>setPage(n=>n+1)}>بعدی</button></div></section>}
    {mode==="allocations"&&allocation&&state==="ready"&&<div className={styles.content}><section className={styles.panel}><h2>{allocation.programTitle} · {allocationStatus[allocation.status]}</h2><dl className={styles.details}><div><dt>مبلغ تخصیص</dt><dd>{faNumber(allocation.amountToman)} تومان</dd></div><div><dt>تاریخ تخصیص</dt><dd>{faDate(allocation.createdAt)}</dd></div><div><dt>درخواست خدمت مرتبط</dt><dd>{allocation.currentServiceTitle??"ندارد"}</dd></div></dl><h3>قواعد تخصیص</h3><p className={styles.rules}>{allocation.rulesSnapshot}</p></section><section className={styles.panel}><h2>سوابق اعتبار</h2><div className={styles.tableWrap}><table><thead><tr><th>نسخه</th><th>رویداد</th><th>مبلغ</th><th>درخواست خدمت</th><th>زمان</th></tr></thead><tbody>{allocation.history.map((x,i)=><tr key={x.version+"-"+i}><td>{faNumber(x.version)}</td><td>{actionLabel[x.action]}</td><td>{faNumber(x.amountToman)} تومان</td><td>{x.serviceTitle??"—"}</td><td>{faDate(x.createdAt)}</td></tr>)}</tbody></table></div></section><a href={root}>بازگشت به اعتبارها</a></div>}
  </main>;
}
