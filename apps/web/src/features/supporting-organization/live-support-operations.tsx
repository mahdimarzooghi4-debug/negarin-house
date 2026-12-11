"use client";

import { useCallback,useEffect,useRef,useState } from "react";
import styles from "./live-support-operations.module.css";

type Mode="programs"|"referrals"|"allocations";
type Program={id:string;title:string;description:string;rules:string;createdAt:string};
type Relationship={id:string;programId:string;eligible:boolean;createdAt:string;negarinApproval:{approvedAt:string}|null};
type Allocation={id:string;program:{title:string};relationship:{id:string};amountToman:string;status:"available"|"reserved"|"consumed";createdAt:string};
type Page<T>={items:T[];page:number;pageSize:number;hasMore:boolean};
type State="loading"|"ready"|"empty"|"unauthorized"|"error";

function record(v:unknown):v is Record<string,unknown>{return !!v&&typeof v==="object"&&!Array.isArray(v);}
function iso(v:unknown):v is string{return typeof v==="string"&&Number.isFinite(new Date(v).getTime())&&new Date(v).toISOString()===v;}
function amount(v:unknown):v is string{return typeof v==="string"&&/^(0|[1-9][0-9]*)$/.test(v);}
function page<T>(v:unknown,parse:(x:unknown)=>T|null):Page<T>|null{
 if(!record(v)||!Array.isArray(v.items)||!Number.isSafeInteger(v.page)||!Number.isSafeInteger(v.pageSize)||typeof v.hasMore!=="boolean")return null;
 const items=v.items.map(parse);if(items.some(x=>x===null))return null;
 return {items:items as T[],page:v.page as number,pageSize:v.pageSize as number,hasMore:v.hasMore};
}
function parseProgram(v:unknown):Program|null{
 if(!record(v)||typeof v.id!=="string"||typeof v.title!=="string"||typeof v.description!=="string"||typeof v.rules!=="string"||!iso(v.createdAt))return null;
 return {id:v.id,title:v.title,description:v.description,rules:v.rules,createdAt:v.createdAt};
}
function parseRelationship(v:unknown):Relationship|null{
 if(!record(v)||typeof v.id!=="string"||typeof v.programId!=="string"||typeof v.eligible!=="boolean"||!iso(v.createdAt))return null;
 let approval:{approvedAt:string}|null=null;
 if(v.negarinApproval!==null){if(!record(v.negarinApproval)||!iso(v.negarinApproval.approvedAt))return null;approval={approvedAt:v.negarinApproval.approvedAt};}
 return {id:v.id,programId:v.programId,eligible:v.eligible,createdAt:v.createdAt,negarinApproval:approval};
}
function parseAllocation(v:unknown):Allocation|null{
 if(!record(v)||typeof v.id!=="string"||!record(v.program)||typeof v.program.title!=="string"||!record(v.relationship)||typeof v.relationship.id!=="string"||!amount(v.amountToman)||!["available","reserved","consumed"].includes(String(v.status))||!iso(v.createdAt))return null;
 return {id:v.id,program:{title:v.program.title},relationship:{id:v.relationship.id},amountToman:v.amountToman,status:v.status as Allocation["status"],createdAt:v.createdAt};
}
const faNumber=(x:number|string)=>{try{return new Intl.NumberFormat("fa-IR").format(typeof x==="string"?BigInt(x):x);}catch{return "—";}};
const faDate=(x:string)=>new Intl.DateTimeFormat("fa-IR-u-ca-persian",{dateStyle:"medium",timeStyle:"short"}).format(new Date(x));
const statuses:Record<Allocation["status"],string>={available:"قابل استفاده",reserved:"رزروشده",consumed:"مصرف‌شده"};

export function SupportingOrganizationSupportOperationsLive({mode}:{mode:Mode}){
 const [programs,setPrograms]=useState<Program[]>([]);
 const [relationships,setRelationships]=useState<Relationship[]>([]);
 const [allocations,setAllocations]=useState<Allocation[]>([]);
 const [state,setState]=useState<State>("loading");
 const [pageNo,setPageNo]=useState(1);
 const [hasMore,setHasMore]=useState(false);
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState("");
 const [reload,setReload]=useState(0);
 const [title,setTitle]=useState("");const [description,setDescription]=useState("");const [rules,setRules]=useState("");
 const [programId,setProgramId]=useState("");const [artistUserId,setArtistUserId]=useState("");const [relationshipId,setRelationshipId]=useState("");const [amountToman,setAmountToman]=useState("");
 const programKey=useRef<string|null>(null);const allocationKey=useRef<string|null>(null);
 const load=useCallback(async()=>{
  setState("loading");
  try{
   const base=mode==="programs"?"/api/supporting-organization/support-programs":mode==="referrals"?"/api/supporting-organization/support-relationships":"/api/supporting-organization/support-allocations";
   const relatedUrl=mode==="referrals"?"/api/supporting-organization/support-programs?page=1&pageSize=50":mode==="allocations"?"/api/supporting-organization/support-relationships?page=1&pageSize=50":null;
   const [response,relatedResponse]=await Promise.all([
    fetch(base+"?page="+pageNo+"&pageSize=20",{cache:"no-store"}),
    relatedUrl?fetch(relatedUrl,{cache:"no-store"}):Promise.resolve(null)
   ]);
   if(response.status===401||response.status===403||relatedResponse?.status===401||relatedResponse?.status===403){setState("unauthorized");return;}
   if(!response.ok||relatedResponse&&!relatedResponse.ok){setState("error");return;}
   const body:unknown=await response.json();
   const parsed=mode==="programs"?page(body,parseProgram):mode==="referrals"?page(body,parseRelationship):page(body,parseAllocation);
   if(!parsed){setState("error");return;}
   if(mode==="programs")setPrograms(parsed.items as Program[]);
   else if(mode==="referrals"){
    setRelationships(parsed.items as Relationship[]);
    const extra:unknown=await relatedResponse!.json(),programPage=page(extra,parseProgram);
    if(!programPage){setState("error");return;}setPrograms(programPage.items);
   }else{
    setAllocations(parsed.items as Allocation[]);
    const extra:unknown=await relatedResponse!.json(),relationshipPage=page(extra,parseRelationship);
    if(!relationshipPage){setState("error");return;}setRelationships(relationshipPage.items);
   }
   setHasMore(parsed.hasMore);setState(parsed.items.length?"ready":"empty");
  }catch{setState("error");}
 },[mode,pageNo,reload]);
 useEffect(()=>{void load();},[load]);
 async function submit(url:string,payload:Record<string,string>,keyType:"program"|"allocation"|"none"){
  setBusy(true);setNotice("");
  try{
   const response=await fetch(url,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(payload)});
   if(response.status===401||response.status===403){setState("unauthorized");return;}
   if(response.status===409){setNotice("وضعیت یا کلید درخواست تغییر کرده است؛ فهرست را تازه کن.");return;}
   if(!response.ok){setNotice("ثبت انجام نشد؛ شناسه‌ها و ورودی‌ها را بررسی کن.");return;}
   await response.json();
   if(keyType==="program")programKey.current=null;
   if(keyType==="allocation")allocationKey.current=null;
   setNotice("ثبت شد.");
   if(keyType==="program"){setTitle("");setDescription("");setRules("");}
   if(keyType==="none")setArtistUserId("");
   if(keyType==="allocation")setAmountToman("");
   setReload(n=>n+1);
  }catch{setNotice("پاسخ سرویس دریافت نشد؛ برای درخواست تکرارپذیر همان ورودی را دوباره ارسال کن.");}
  finally{setBusy(false);}
 }
 function createProgram(){
  if(!title.trim()||!description.trim()||!rules.trim())return;
  const key=programKey.current??crypto.randomUUID();programKey.current=key;
  void submit("/api/supporting-organization/support-programs",{idempotencyKey:key,title:title.trim(),description:description.trim(),rules:rules.trim()},"program");
 }
 function createRelationship(){
  if(!programId||!uuid.test(artistUserId.trim())){setNotice("برنامه را انتخاب کن و شناسه هنرمند معتبر وارد کن.");return;}
  void submit("/api/supporting-organization/support-programs/"+programId+"/relationships",{artistUserId:artistUserId.trim()},"none");
 }
 function createAllocation(){
  if(!relationshipId||!/^[1-9][0-9]*$/.test(amountToman)){setNotice("رابطه حمایتی و مبلغ معتبر را انتخاب کن.");return;}
  const key=allocationKey.current??crypto.randomUUID();allocationKey.current=key;
  void submit("/api/supporting-organization/support-relationships/"+relationshipId+"/allocations",{idempotencyKey:key,amountToman},"allocation");
 }
 const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
 const route="/supporting-organization/";
 return <main className={styles.page} dir="rtl" lang="fa-IR">
  <header className={styles.header}><div><p className={styles.eyebrow}>خانه نگارین / سازمان حامی</p><h1>{mode==="programs"?"برنامه‌های حمایتی":mode==="referrals"?"ارجاع هنرمندان":"تخصیص اعتبار"}</h1><p className={styles.description}>هر عملیات با دسترسی سازمان حامی در API ثبت و کنترل می‌شود.</p></div><nav className={styles.nav}><a href={route+"activity-report"}>گزارش‌ها</a><a href={route+"support-programs"}>برنامه‌ها</a><a href={route+"artist-referrals"}>ارجاع هنرمند</a><a href={route+"my-supports"}>تخصیص‌ها</a></nav></header>
  {notice&&<p className={styles.notice} role="status">{notice}</p>}
  {state==="loading"&&<p className={styles.notice} role="status">در حال دریافت اطلاعات…</p>}
  {state==="unauthorized"&&<p className={styles.notice} role="alert">برای این بخش نشست سازمان حامی لازم است.</p>}
  {state==="error"&&<section className={styles.notice} role="alert"><p>دریافت اطلاعات ناموفق بود.</p><button onClick={()=>setReload(n=>n+1)}>تلاش دوباره</button></section>}
  {state==="empty"&&<p className={styles.notice}>موردی برای نمایش وجود ندارد.</p>}
  {mode==="programs"&&<section className={styles.panel}><h2>ایجاد برنامه حمایتی</h2><label>عنوان<input maxLength={200} value={title} onChange={e=>setTitle(e.target.value)}/></label><label>شرح<textarea maxLength={4000} value={description} onChange={e=>setDescription(e.target.value)}/></label><label>قواعد برنامه<textarea maxLength={8000} value={rules} onChange={e=>setRules(e.target.value)}/></label><button disabled={busy||!title.trim()||!description.trim()||!rules.trim()} onClick={createProgram}>ثبت برنامه</button></section>}
  {mode==="programs"&&state==="ready"&&<section className={styles.panel}><h2>برنامه‌های ثبت‌شده</h2><div className={styles.tableWrap}><table><thead><tr><th>عنوان</th><th>شرح</th><th>قواعد</th><th>ثبت‌شده در</th></tr></thead><tbody>{programs.map(x=><tr key={x.id}><th scope="row">{x.title}</th><td>{x.description}</td><td>{x.rules}</td><td>{faDate(x.createdAt)}</td></tr>)}</tbody></table></div></section>}
  {mode==="referrals"&&<section className={styles.panel}><h2>ارجاع هنرمند به برنامه</h2><label>برنامه<select value={programId} onChange={e=>setProgramId(e.target.value)}><option value="">انتخاب برنامه</option>{programs.map(x=><option key={x.id} value={x.id}>{x.title}</option>)}</select></label><label>شناسه هنرمند<input dir="ltr" value={artistUserId} onChange={e=>setArtistUserId(e.target.value)} placeholder="UUID"/></label><button disabled={busy||!programId||!uuid.test(artistUserId.trim())} onClick={createRelationship}>ثبت ارجاع</button></section>}
  {mode==="referrals"&&state==="ready"&&<section className={styles.panel}><h2>ارجاع‌های ثبت‌شده</h2><div className={styles.tableWrap}><table><thead><tr><th>شناسه برنامه</th><th>زمان ارجاع</th><th>تأیید نگارین</th><th>وضعیت</th></tr></thead><tbody>{relationships.map(x=><tr key={x.id}><td>{x.programId}</td><td>{faDate(x.createdAt)}</td><td>{x.negarinApproval?faDate(x.negarinApproval.approvedAt):"در انتظار"}</td><td>{x.eligible?"واجد شرایط":"در انتظار تأیید"}</td></tr>)}</tbody></table></div></section>}
  {mode==="allocations"&&<section className={styles.panel}><h2>تخصیص اعتبار به رابطه حمایتی</h2><label>رابطه حمایتی<select value={relationshipId} onChange={e=>setRelationshipId(e.target.value)}><option value="">انتخاب رابطه</option>{relationships.filter(x=>x.eligible).map(x=><option key={x.id} value={x.id}>{x.id}</option>)}</select></label><label>مبلغ (تومان)<input inputMode="numeric" maxLength={18} value={amountToman} onChange={e=>setAmountToman(e.target.value.replace(/\D/g,""))}/></label><button disabled={busy||!relationshipId||!/^[1-9][0-9]*$/.test(amountToman)} onClick={createAllocation}>ثبت تخصیص</button><p className={styles.description}>این عملیات اعتبار حمایتی ثبت می‌کند؛ برداشت یا انتقال وجه در این صفحه وجود ندارد.</p></section>}
  {mode==="allocations"&&state==="ready"&&<section className={styles.panel}><h2>تخصیص‌های ثبت‌شده</h2><div className={styles.tableWrap}><table><thead><tr><th>برنامه</th><th>مبلغ</th><th>وضعیت</th><th>زمان</th></tr></thead><tbody>{allocations.map(x=><tr key={x.id}><td>{x.program.title}</td><td>{faNumber(x.amountToman)} تومان</td><td>{statuses[x.status]}</td><td>{faDate(x.createdAt)}</td></tr>)}</tbody></table></div></section>}
  {(state==="ready"||state==="empty")&&mode!=="programs"&&<div className={styles.pagination}><button disabled={pageNo<=1||busy} onClick={()=>setPageNo(n=>Math.max(1,n-1))}>قبلی</button><span>صفحهٔ {faNumber(pageNo)}</span><button disabled={!hasMore||busy} onClick={()=>setPageNo(n=>n+1)}>بعدی</button></div>}
 </main>;
}
