"use client";

import { useCallback, useEffect, useState } from "react";
import styles from "./live-reporting.module.css";

type ProgramSummary = {
  program: { id: string; title: string; source: string };
  relationships: { total: number; eligible: number; pendingNegarinApproval: number };
  allocations: {
    total: number;
    allocatedToman: string;
    currentAvailableToman: string;
    currentReservedToman: string;
    currentConsumedToman: string;
  };
};
type Summary = {
  totals: {
    programs: number;
    relationships: number;
    eligibleRelationships: number;
    pendingNegarinApprovalRelationships: number;
    allocations: number;
    allocatedToman: string;
    currentAvailableToman: string;
    currentReservedToman: string;
    currentConsumedToman: string;
  };
  programs: ProgramSummary[];
};
type ActivityItem = {
  id: string;
  action: string;
  amountToman: string;
  createdAt: string;
  program: { title: string };
  serviceRequest: { title: string } | null;
};
type ActivityPage = { page: number; pageSize: number; hasMore: boolean; items: ActivityItem[] };
type Mode = "summary" | "activity";
type Audience = "organization" | "artist" | "admin";

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function natural(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}
function amount(value: unknown): value is string {
  return typeof value === "string" && /^(0|[1-9][0-9]*)$/.test(value);
}
function parseSummary(value: unknown): Summary | null {
  if (!isRecord(value) || !isRecord(value.totals) || !Array.isArray(value.programs)) return null;
  const totals=value.totals;
  const countKeys=["programs","relationships","eligibleRelationships","pendingNegarinApprovalRelationships","allocations"] as const;
  const amountKeys=["allocatedToman","currentAvailableToman","currentReservedToman","currentConsumedToman"] as const;
  if (countKeys.some(key=>!natural(totals[key])) || amountKeys.some(key=>!amount(totals[key]))) return null;
  const programs: ProgramSummary[]=[];
  for(const entry of value.programs){
    if(!isRecord(entry)||!isRecord(entry.program)||!isRecord(entry.relationships)||!isRecord(entry.allocations))return null;
    const p=entry.program,r=entry.relationships,a=entry.allocations;
    if(typeof p.id!=="string"||typeof p.title!=="string"||typeof p.source!=="string")return null;
    if(!natural(r.total)||!natural(r.eligible)||!natural(r.pendingNegarinApproval)||!natural(a.total))return null;
    if(amountKeys.some(key=>!amount(a[key])))return null;
    programs.push({program:{id:p.id,title:p.title,source:p.source},relationships:{total:r.total,eligible:r.eligible,pendingNegarinApproval:r.pendingNegarinApproval},allocations:{total:a.total,allocatedToman:a.allocatedToman as string,currentAvailableToman:a.currentAvailableToman as string,currentReservedToman:a.currentReservedToman as string,currentConsumedToman:a.currentConsumedToman as string}});
  }
  return {totals:{
    programs:totals.programs as number,relationships:totals.relationships as number,eligibleRelationships:totals.eligibleRelationships as number,
    pendingNegarinApprovalRelationships:totals.pendingNegarinApprovalRelationships as number,allocations:totals.allocations as number,
    allocatedToman:totals.allocatedToman as string,currentAvailableToman:totals.currentAvailableToman as string,
    currentReservedToman:totals.currentReservedToman as string,currentConsumedToman:totals.currentConsumedToman as string
  },programs};
}
function parseActivity(value: unknown): ActivityPage | null {
  if(!isRecord(value)||!natural(value.page)||!natural(value.pageSize)||typeof value.hasMore!=="boolean"||!Array.isArray(value.items))return null;
  const items:ActivityItem[]=[];
  for(const entry of value.items){
    if(!isRecord(entry)||!isRecord(entry.program)||typeof entry.id!=="string"||typeof entry.action!=="string"||!amount(entry.amountToman)||typeof entry.createdAt!=="string"||typeof entry.program.title!=="string")return null;
    const serviceRequest=entry.serviceRequest===null?null:isRecord(entry.serviceRequest)&&typeof entry.serviceRequest.title==="string"?{title:entry.serviceRequest.title}:undefined;
    if(serviceRequest===undefined)return null;
    const parsedDate=new Date(entry.createdAt);
    if(!Number.isFinite(parsedDate.getTime())||parsedDate.toISOString()!==entry.createdAt)return null;
    items.push({id:entry.id,action:entry.action,amountToman:entry.amountToman,createdAt:entry.createdAt,program:{title:entry.program.title},serviceRequest});
  }
  return {page:value.page,pageSize:value.pageSize,hasMore:value.hasMore,items};
}
function faNumber(value: number | string): string {
  try { return new Intl.NumberFormat("fa-IR").format(typeof value==="string"?BigInt(value):value); }
  catch { return "—"; }
}
function faDate(value: string): string {
  return new Intl.DateTimeFormat("fa-IR-u-ca-persian",{dateStyle:"medium",timeStyle:"short"}).format(new Date(value));
}
function actionLabel(value: string): string {
  const labels:Record<string,string>={allocated:"تخصیص اعتبار",reserved:"رزرو اعتبار",released:"آزادسازی اعتبار",consumed:"مصرف اعتبار",reversed:"برگشت اعتبار"};
  return labels[value]??"رویداد پشتیبانی";
}

export function SupportingOrganizationReportingLive({mode,audience="organization"}:{mode:Mode;audience?:Audience}) {
  const apiBase=audience==="organization"?"/api/supporting-organization":`/api/${audience}`;
  const portalBase=audience==="organization"?"/supporting-organization":`/${audience}`;
  const audienceLabel=audience==="organization"?"سازمان حامی":audience==="artist"?"هنرمند":"مدیر نگارین";
  const [summary,setSummary]=useState<Summary|null>(null);
  const [activity,setActivity]=useState<ActivityPage|null>(null);
  const [page,setPage]=useState(1);
  const [state,setState]=useState<"loading"|"ready"|"empty"|"unauthorized"|"error">("loading");
  const [reload,setReload]=useState(0);
  const load=useCallback(async()=>{
    setState("loading");
    try{
      const url=mode==="summary"?`${apiBase}/support-report`:`${apiBase}/support-activity?page=${page}&pageSize=20`;
      const response=await fetch(url,{cache:"no-store"});
      if(response.status===401||response.status===403){setState("unauthorized");return;}
      if(!response.ok){setState("error");return;}
      const body:unknown=await response.json();
      if(mode==="summary"){
        const parsed=parseSummary(body);
        if(!parsed){setState("error");return;}
        setSummary(parsed);
        setState(parsed.programs.length?"ready":"empty");
      }else{
        const parsed=parseActivity(body);
        if(!parsed){setState("error");return;}
        setActivity(parsed);
        setState(parsed.items.length?"ready":"empty");
      }
    }catch{setState("error");}
  },[mode,page,reload,apiBase]);
  useEffect(()=>{void load();},[load]);
  const totals=summary?.totals;
  return <main className={styles.page} dir="rtl" lang="fa-IR">
    <header className={styles.header}>
      <div>
        <p className={styles.eyebrow}>خانه نگارین / {audienceLabel}</p>
        <h1>{mode==="summary"?"گزارش فعالیت":"گزارش تفصیلی"}</h1>
        <p className={styles.description}>گزارش بر اساس دسترسی نشست فعلی از API دریافت می‌شود.</p>
      </div>
      <nav className={styles.nav} aria-label="گزارش‌ها">
        <a aria-current={mode==="summary"?"page":undefined} href={`${portalBase}/${audience==="organization"?"activity-report":"support-report"}`}>خلاصه</a>
        <a aria-current={mode==="activity"?"page":undefined} href={`${portalBase}/${audience==="organization"?"activity-detail-report":"support-activity"}`}>سوابق تفصیلی</a>
      </nav>
    </header>
    {state==="loading"&&<p className={styles.notice} role="status">در حال دریافت گزارش…</p>}
    {state==="unauthorized"&&<section className={styles.notice} role="alert"><h2>دسترسی لازم است</h2><p>برای مشاهدهٔ گزارش باید با نشست معتبر {audienceLabel} وارد شوید.</p></section>}
    {state==="error"&&<section className={styles.notice} role="alert"><h2>گزارش دریافت نشد</h2><p>اتصال یا قالب پاسخ گزارش در دسترس نیست.</p><button onClick={()=>setReload(value=>value+1)}>تلاش دوباره</button></section>}
    {state==="empty"&&<p className={styles.notice}>هنوز گزارشی برای نمایش وجود ندارد.</p>}
    {mode==="summary"&&totals&&state==="ready"&&<div className={styles.content}>
      <section className={styles.cards} aria-label="خلاصه حمایت‌ها">
        <article><span>برنامه‌های حمایتی</span><strong>{faNumber(totals.programs)}</strong></article>
        <article><span>هنرمندان مرتبط</span><strong>{faNumber(totals.relationships)}</strong></article>
        <article><span>تخصیص‌ها</span><strong>{faNumber(totals.allocations)}</strong></article>
        <article><span>اعتبار در دسترس</span><strong>{faNumber(totals.currentAvailableToman)} تومان</strong></article>
      </section>
      <section className={styles.panel}>
        <h2>برنامه‌ها و تخصیص‌ها</h2>
        <div className={styles.tableWrap}><table>
          <thead><tr><th>برنامه</th><th>هنرمندان واجدشرایط</th><th>در انتظار تأیید</th><th>اعتبار تخصیص‌یافته</th><th>رزروشده</th><th>مصرف‌شده</th></tr></thead>
          <tbody>{summary.programs.map(item=><tr key={item.program.id}>
            <th scope="row">{item.program.title}</th><td>{faNumber(item.relationships.eligible)} از {faNumber(item.relationships.total)}</td>
            <td>{faNumber(item.relationships.pendingNegarinApproval)}</td><td>{faNumber(item.allocations.allocatedToman)} تومان</td>
            <td>{faNumber(item.allocations.currentReservedToman)} تومان</td><td>{faNumber(item.allocations.currentConsumedToman)} تومان</td>
          </tr>)}</tbody>
        </table></div>
      </section>
    </div>}
    {mode==="activity"&&activity&&state==="ready"&&<section className={styles.panel}>
      <h2>سوابق اعتبار و فعالیت</h2>
      <div className={styles.tableWrap}><table>
        <thead><tr><th>زمان</th><th>رویداد</th><th>برنامه</th><th>درخواست خدمت</th><th>مبلغ</th></tr></thead>
        <tbody>{activity.items.map(item=><tr key={item.id}>
          <td>{faDate(item.createdAt)}</td><td>{actionLabel(item.action)}</td><td>{item.program.title}</td>
          <td>{item.serviceRequest?.title??"—"}</td><td>{faNumber(item.amountToman)} تومان</td>
        </tr>)}</tbody>
      </table></div>
      <div className={styles.pagination}>
        <button disabled={page<=1} onClick={()=>setPage(value=>Math.max(1,value-1))}>قبلی</button>
        <span>صفحهٔ {faNumber(activity.page)}</span>
        <button disabled={!activity.hasMore} onClick={()=>setPage(value=>value+1)}>بعدی</button>
      </div>
    </section>}
  </main>;
}
