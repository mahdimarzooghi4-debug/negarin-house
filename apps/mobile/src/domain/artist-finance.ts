import { apiJson } from "../api/client";
import { parseIdentityContext } from "../auth/identity";
import { isUuid } from "../customer/commerce-types";
import type { ArtistOrderStatus } from "./artist-data";

export const financePageSize=20;
export const holdLabels={
  order_not_paid:"پرداخت سفارش تأیید نشده است",
  payment_evidence_missing_or_inconsistent:"شواهد پرداخت ناقص یا ناسازگار است",
  customer_receipt_missing:"دریافت مشتری ثبت نشده است",
  shipment_issue_open:"مسئله ارسال باز است",
  refund_review_pending:"بررسی بازپرداخت در انتظار است",
  approved_refund_not_executed:"بازپرداخت تأیید شده اما اجرای آن ثبت نشده است",
  financial_records_inconsistent:"سوابق مالی ناسازگار است"
} as const;
export type FinanceHold=keyof typeof holdLabels;
export type FinancePosition={
  orderId:string;currency:"toman";createdAt:string;paidAt:string|null;preparationStatus:ArtistOrderStatus;customerReceiptConfirmed:boolean;
  merchandiseSubtotalToman:string;approvedRefundToman:string;remainingMerchandiseToman:string|null;reviewableForSettlementToman:string;
  commissionToman:"0";shippingAllocationToman:null;recordedRefundExecutedToman:"0";recordedSettledToman:"0";
  settlementStatus:"blocked"|"awaiting_finance_review";holds:FinanceHold[];
  items:{productId:string;title:string;quantity:number;unitPriceToman:string}[];
};
const totalKeys=["merchandiseSubtotalToman","approvedRefundToman","reviewableForSettlementToman"] as const;
export type FinancePage={page:number;pageSize:number;hasMore:boolean;items:FinancePosition[];pageTotals:Pick<FinancePosition,typeof totalKeys[number]>};
function check(ok:unknown):asserts ok {if(!ok)throw new Error("پاسخ مالی معتبر نیست؛ اطلاعات جایگزین نمایش داده نمی‌شود.");}
function record(v:unknown,keys:readonly string[]):Record<string,unknown>{
  check(v!==null&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.prototype.hasOwnProperty.call(v,k)));
  return v as Record<string,unknown>;
}
function decimal(v:unknown,signed=false):string{
  check(typeof v==="string"&&(signed?/^(0|-?[1-9]\d*)$/:/^(0|[1-9]\d*)$/).test(v));return v;
}
function date(v:unknown):string {check(typeof v==="string"&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v);return v;}
function choice<T extends string>(v:unknown,values:readonly T[]):T{check(typeof v==="string"&&values.includes(v as T));return v as T;}
const states:ArtistOrderStatus[]=["awaiting_acceptance","accepted","preparing","packaging","ready_for_dispatch"];
const holdKeys=Object.keys(holdLabels) as FinanceHold[];
export function parseFinancePosition(value:unknown):FinancePosition{
  const x=record(value,["orderId","currency","createdAt","paidAt","preparationStatus","customerReceiptConfirmed","merchandiseSubtotalToman","approvedRefundToman","remainingMerchandiseToman","reviewableForSettlementToman","commissionToman","shippingAllocationToman","recordedRefundExecutedToman","recordedSettledToman","settlementStatus","holds","items"]);
  check(isUuid(x.orderId)&&x.currency==="toman"&&typeof x.customerReceiptConfirmed==="boolean"&&x.commissionToman==="0"&&x.shippingAllocationToman===null&&x.recordedRefundExecutedToman==="0"&&x.recordedSettledToman==="0");
  const merchandiseSubtotalToman=decimal(x.merchandiseSubtotalToman,true),approvedRefundToman=decimal(x.approvedRefundToman,true);
  const remainingMerchandiseToman=x.remainingMerchandiseToman===null?null:decimal(x.remainingMerchandiseToman);
  const reviewableForSettlementToman=decimal(x.reviewableForSettlementToman);
  const settlementStatus=choice(x.settlementStatus,["blocked","awaiting_finance_review"] as const);
  check(Array.isArray(x.holds)&&Array.isArray(x.items));
  const holds=x.holds.map(v=>choice(v,holdKeys));
  check(new Set(holds).size===holds.length);
  const merchandise=BigInt(merchandiseSubtotalToman),refund=BigInt(approvedRefundToman);
  const inconsistent=merchandise<0n||refund<0n||refund>merchandise;
  // Validate the existing server projection; never construct or substitute a settlement amount.
  check(holds.includes("financial_records_inconsistent")===inconsistent&&
    holds.includes("customer_receipt_missing")===!x.customerReceiptConfirmed&&
    holds.includes("approved_refund_not_executed")===(refund>0n)&&
    (inconsistent?remainingMerchandiseToman===null:remainingMerchandiseToman===(merchandise-refund).toString())&&
    (holds.length?settlementStatus==="blocked"&&reviewableForSettlementToman==="0":settlementStatus==="awaiting_finance_review"&&remainingMerchandiseToman!==null&&reviewableForSettlementToman===remainingMerchandiseToman));
  const items=x.items.map(v=>{
    const i=record(v,["productId","title","quantity","unitPriceToman"]);
    check(isUuid(i.productId)&&typeof i.title==="string"&&i.title.trim()&&typeof i.quantity==="number"&&Number.isSafeInteger(i.quantity)&&i.quantity>0);
    return {productId:i.productId,title:i.title,quantity:i.quantity,unitPriceToman:decimal(i.unitPriceToman,true)};
  });
  check(new Set(items.map(i=>i.productId.toLowerCase())).size===items.length&&items.reduce((sum,i)=>sum+BigInt(i.unitPriceToman)*BigInt(i.quantity),0n)===merchandise);
  return {orderId:x.orderId,currency:"toman",createdAt:date(x.createdAt),paidAt:x.paidAt===null?null:date(x.paidAt),preparationStatus:choice(x.preparationStatus,states),customerReceiptConfirmed:x.customerReceiptConfirmed,
    merchandiseSubtotalToman,approvedRefundToman,remainingMerchandiseToman,reviewableForSettlementToman,commissionToman:"0",shippingAllocationToman:null,recordedRefundExecutedToman:"0",recordedSettledToman:"0",settlementStatus,holds,items};
}
export function parseFinancePage(value:unknown,page:number):FinancePage{
  const x=record(value,["page","pageSize","hasMore","items","pageTotals"]);
  check(Number.isInteger(page)&&page>=1&&page<=1000&&x.page===page&&x.pageSize===financePageSize&&typeof x.hasMore==="boolean"&&Array.isArray(x.items)&&x.items.length<=financePageSize&&(!x.hasMore||x.items.length===financePageSize));
  const items=x.items.map(parseFinancePosition);
  check(new Set(items.map(i=>i.orderId.toLowerCase())).size===items.length);
  const totals=record(x.pageTotals,totalKeys);
  const pageTotals={merchandiseSubtotalToman:decimal(totals.merchandiseSubtotalToman,true),approvedRefundToman:decimal(totals.approvedRefundToman,true),reviewableForSettlementToman:decimal(totals.reviewableForSettlementToman)};
  for(const key of totalKeys)check(items.reduce((sum,i)=>sum+BigInt(i[key]),0n).toString()===pageTotals[key]);
  return {page,pageSize:financePageSize,hasMore:x.hasMore,items,pageTotals};
}
const root="/api/v1/artist/finance/orders";
async function owner(token:string,artistId:string,signal?:AbortSignal){
  check(isUuid(artistId)&&!signal?.aborted);
  const context=parseIdentityContext(await apiJson("/api/v1/identity/context",token,{signal}));
  check(context.activeRole==="artist"&&context.userId===artistId&&!signal?.aborted);
}
export async function readFinancePage(token:string,artistId:string,page:number,signal?:AbortSignal){
  check(Number.isInteger(page)&&page>=1&&page<=1000);
  await owner(token,artistId,signal);
  const result=parseFinancePage(await apiJson(root+"?page="+page+"&pageSize="+financePageSize,token,{signal}),page);
  check(!signal?.aborted);return result;
}
export async function readFinancePosition(token:string,artistId:string,orderId:string,signal?:AbortSignal){
  check(isUuid(orderId));await owner(token,artistId,signal);
  const result=parseFinancePosition(await apiJson(root+"/"+orderId,token,{signal}));
  check(result.orderId===orderId&&!signal?.aborted);return result;
}
