"use client";

import {useCallback,useEffect,useState} from "react";
import styles from "./live-support-review.module.css";

type Approval={approvedByUserId:string;approvedAt:string};
type Relationship={id:string;programId:string;artistUserId:string;eligible:boolean;version:number;createdAt:string;sponsorApproval:Approval;negarinApproval:Approval|null};
type Page={items:Relationship[];page:number;pageSize:number;hasMore:boolean};
type State="loading"|"ready"|"empty"|"unauthorized"|"error";

function record(v:unknown):v is Record<string,unknown>{return !!v&&typeof v==="object"&&!Array.isArray(v);}
function iso(v:unknown):v is string{return typeof v==="string"&&Number.isFinite(new Date(v).getTime())&&new Date(v).toISOString()===v;}
function natural(v:unknown):v is number{return typeof v==="number"&&Number.isSafeInteger(v)&&v>=0;}
function approval(v:unknown):Approval|null{
 if(!record(v)||typeof v.approvedByUserId!=="string"||!iso(v.approvedAt))return null;
 return {approvedByUserId:v.approvedByUserId,approvedAt:v.approvedAt};
}
function relationship(v:unknown):Relationship|null{
 if(!record(v)||typeof v.id!=="string"||typeof v.programId!=="string"||typeof v.artistUserId!=="string"||typeof v.eligible!=="boolean"||!natural(v.version)||!iso(v.createdAt))return null;
 const sponsor=approval(v.sponsorApproval),negarin=v.negarinApproval===null?null:approval(v.negarinApproval);
 if(!sponsor||(v.negarinApproval!==null&&!negarin))return null;
 return {id:v.id,programId:v.programId,artistUserId:v.artistUserId,eligible:v.eligible,version:v.version,createdAt:v.createdAt,sponsorApproval:sponsor,negarinApproval:negarin};
}
function parsePage(v:unknown):Page|null{
 if(!record(v)||!Array.isArray(v.items)||!natural(v.page)||!natural(v.pageSize)||typeof v.hasMore!=="boolean")return null;
 const items=v.items.map(relationship);if(items.some(x=>x===null))return null;
 return {items:items as Relationship[],page:v.page,pageSize:v.pageSize,hasMore:v.hasMore};
}
const faNumber=(x:number)=>new Intl.NumberFormat("fa-IR").format(x);
const faDate=(x:string)=>new Intl.DateTimeFormat("fa-IR-u-ca-persian",{dateStyle:"medium",timeStyle:"short"}).format(new Date(x));

export function AdminSupportRelationshipReviewLive(){
 const [items,setItems]=useState<Relationship[]>([]);
 const [page,setPage]=useState(1);
 const [hasMore,setHasMore]=useState(false);
 const [state,setState]=useState<State>("loading");
 const [busy,setBusy]=useState<string|null>(null);
 const [notice,setNotice]=useState("");
 const [reload,setReload]=useState(0);
 const load=useCallback(async()=>{
  setState("loading");
  try{
   const response=await fetch("/api/admin/support-relationships?page="+page+"&pageSize=20",{cache:"no-store"});
   if(response.status===401||response.status===403){setState("unauthorized");return;}
   if(!response.ok){setState("error");return;}
   const body:unknown=await response.json(),parsed=parsePage(body);
   if(!parsed){setState("error");return;}
   setItems(parsed.items);setHasMore(parsed.hasMore);setState(parsed.items.length?"ready":"empty");
  }catch{setState("error");}
 },[page,reload]);
 useEffect(()=>{void load();},[load]);
 async function approve(item:Relationship){
  if(item.negarinApproval||busy||!window.confirm("این ارجاع را با نسخهٔ فعلی تأیید می‌کنی؟"))return;
  setBusy(item.id);setNotice("");
  try{
   const response=await fetch("/api/admin/support-relationships/"+item.id+"/approve",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({version:item.version})});
   if(response.status===409){setNotice("نسخه تغییر کرده است؛ فهرست تازه می‌شود.");setReload(n=>n+1);return;}
   if(response.status===401||response.status===403){setState("unauthorized");return;}
   if(!response.ok){setNotice("تأیید ثبت نشد؛ دسترسی و وضعیت ارجاع را بررسی کن.");return;}
   const body:unknown=await response.json(),updated=relationship(body);
   if(!updated){setNotice("پاسخ سرور معتبر نبود.");return;}
   setItems(current=>current.map(x=>x.id===updated.id?updated:x));setNotice("ارجاع تأیید شد.");
  }catch{setNotice("ارتباط با سرویس برقرار نشد.");}
  finally{setBusy(null);}
 }
 return <main className={styles.page} dir="rtl" lang="fa-IR">
  <header className={styles.header}><div><p className={styles.eyebrow}>خانه نگارین / مدیر</p><h1>بررسی ارجاع‌های حمایتی</h1><p className={styles.description}>تأیید فقط برای نقش دارای دسترسی حوزهٔ هنرمندان مجاز است؛ API مالک نهایی کنترل دسترسی و نسخه است.</p></div><nav className={styles.nav}><a href="/admin/support-report">گزارش حمایت</a><a href="/admin/support-referrals">بررسی ارجاع‌ها</a></nav></header>
  {notice&&<p className={styles.notice} role="status">{notice}</p>}
  {state==="loading"&&<p className={styles.notice} role="status">در حال دریافت ارجاع‌ها…</p>}
  {state==="unauthorized"&&<p className={styles.notice} role="alert">نشست معتبر با دسترسی حوزهٔ هنرمندان لازم است.</p>}
  {state==="error"&&<section className={styles.notice} role="alert"><p>فهرست ارجاع‌ها دریافت نشد.</p><button onClick={()=>setReload(n=>n+1)}>تلاش دوباره</button></section>}
  {state==="empty"&&<p className={styles.notice}>ارجاعی برای نمایش وجود ندارد.</p>}
  {state==="ready"&&<section className={styles.panel}><h2>ارجاع‌های هنرمندان</h2><div className={styles.tableWrap}><table><thead><tr><th>هنرمند</th><th>برنامه</th><th>ثبت حامی</th><th>وضعیت نگارین</th><th>نسخه</th><th>اقدام</th></tr></thead><tbody>{items.map(item=><tr key={item.id}><td>{item.artistUserId}</td><td>{item.programId}</td><td>{faDate(item.sponsorApproval.approvedAt)}</td><td>{item.negarinApproval?faDate(item.negarinApproval.approvedAt):"در انتظار تأیید"}</td><td>{faNumber(item.version)}</td><td>{item.negarinApproval?"تأییدشده":<button disabled={busy!==null} onClick={()=>void approve(item)}>{busy===item.id?"در حال ثبت…":"تأیید ارجاع"}</button>}</td></tr>)}</tbody></table></div><div className={styles.pagination}><button disabled={page<=1||busy!==null} onClick={()=>setPage(n=>Math.max(1,n-1))}>قبلی</button><span>صفحهٔ {faNumber(page)}</span><button disabled={!hasMore||busy!==null} onClick={()=>setPage(n=>n+1)}>بعدی</button></div></section>}
 </main>;
}
