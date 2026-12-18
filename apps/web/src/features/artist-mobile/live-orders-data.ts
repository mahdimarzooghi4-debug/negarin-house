export type ArtistOrderStatus="awaiting_acceptance"|"accepted"|"preparing"|"packaging"|"ready_for_dispatch";
export type ArtistOrder={orderId:string;status:ArtistOrderStatus;version:number;createdAt:string;updatedAt:string;shipment:unknown;merchandiseSubtotalToman:string;items:Array<{productId:string;title:string;quantity:number;unitPriceToman:string;imageIds:string[]}>};
export type ArtistOrdersPage={page:number;pageSize:number;hasMore:boolean;items:ArtistOrder[]};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const statuses:ArtistOrderStatus[]=["awaiting_acceptance","accepted","preparing","packaging","ready_for_dispatch"];
function record(value:unknown):Record<string,unknown>{if(!value||typeof value!=="object"||Array.isArray(value))throw Error("پاسخ سفارش‌ها معتبر نیست.");return value as Record<string,unknown>;}
function text(value:unknown):string{if(typeof value!=="string")throw Error("اطلاعات سفارش ناقص است.");return value;}
function integer(value:unknown):number{if(!Number.isSafeInteger(value)||Number(value)<0)throw Error("نسخه سفارش معتبر نیست.");return Number(value);}
export function parseArtistOrders(value:unknown):ArtistOrdersPage{
 const root=record(value);if(!Array.isArray(root.items)||typeof root.hasMore!=="boolean")throw Error("فهرست سفارش‌ها معتبر نیست.");
 const page=integer(root.page),pageSize=integer(root.pageSize);if(page<1||page>1000||pageSize<1||pageSize>50)throw Error("صفحه‌بندی سفارش‌ها معتبر نیست.");
 const items=root.items.map(raw=>{const o=record(raw);
  if(!uuid.test(text(o.orderId))||!statuses.includes(o.status as ArtistOrderStatus)||!Array.isArray(o.items))throw Error("شناسه یا وضعیت سفارش معتبر نیست.");
  const lines=o.items.map(rawLine=>{const line=record(rawLine);
   if(!uuid.test(text(line.productId))||!Array.isArray(line.imageIds)||!line.imageIds.every(x=>typeof x==="string")||!Number.isSafeInteger(line.quantity)||Number(line.quantity)<1||!/^[0-9]+$/.test(text(line.unitPriceToman)))throw Error("قلم سفارش معتبر نیست.");
   return {productId:text(line.productId),title:text(line.title),quantity:Number(line.quantity),unitPriceToman:text(line.unitPriceToman),imageIds:line.imageIds as string[]};
  });
  if(!/^[0-9]+$/.test(text(o.merchandiseSubtotalToman)))throw Error("مبلغ سفارش معتبر نیست.");
  const createdAt=text(o.createdAt),updatedAt=text(o.updatedAt);if(!Number.isFinite(Date.parse(createdAt))||!Number.isFinite(Date.parse(updatedAt)))throw Error("تاریخ سفارش معتبر نیست.");
  return {orderId:text(o.orderId),status:o.status as ArtistOrderStatus,version:integer(o.version),createdAt,updatedAt,shipment:o.shipment,merchandiseSubtotalToman:text(o.merchandiseSubtotalToman),items:lines};
 });
 return {page,pageSize,hasMore:root.hasMore,items};
}
export async function requestArtistOrders(page:number,signal?:AbortSignal):Promise<ArtistOrdersPage>{
 const response=await fetch("/api/artist/orders?page="+page+"&pageSize=20",{cache:"no-store",signal});
 if(!response.ok)throw Error(response.status===401?"برای مشاهده سفارش‌ها وارد حساب هنرمند شوید.":"دریافت سفارش‌ها انجام نشد. دوباره تلاش کنید.");
 return parseArtistOrders(await response.json());
}

export type ArtistOrderHistory={version:number;fromStatus:ArtistOrderStatus;toStatus:ArtistOrderStatus;createdAt:string};
export type ArtistShippingAddress={recipientName:string;recipientPhone:string;province:string;city:string;postalCode:string;fullAddress:string};
export type ArtistShipment={id:string;customerVersion:number;status:"reported_dispatched";source:"artist_report";carrierVerified:false;carrierName:string;trackingCode:string;reportedAt:string;receipt:{source:"customer_confirmation";receivedAt:string}|null;issue:{kind:string;description:string;status:"open"|"in_review"|"closed";resolution:string|null;resolutionSummary:string|null;refundReview:{decision:"approved"|"rejected";amountToman:string|null;reviewedAt:string;executionStatus:"not_executed"}|null}|null};
export type ArtistOrderDetail=ArtistOrder&{shippingAddress:ArtistShippingAddress;history:ArtistOrderHistory[];shipment:ArtistShipment|null};
const isoDate=(v:unknown):v is string=>typeof v==="string"&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
function parseArtistShipment(v:unknown):ArtistShipment|null{
 if(v===null)return null;
 const s=record(v);
 const id=text(s.id), customerVersion=integer(s.customerVersion), carrierName=text(s.carrierName), trackingCode=text(s.trackingCode);
 if(!uuid.test(id)||!customerVersion||s.status!=="reported_dispatched"||s.source!=="artist_report"||s.carrierVerified!==false||!carrierName||!trackingCode||!isoDate(s.reportedAt))throw Error("گزارش ارسال سفارش معتبر نیست.");
 let receipt:ArtistShipment["receipt"]=null;
 if(s.receipt!==null){const r=record(s.receipt);if(r.source!=="customer_confirmation"||!isoDate(r.receivedAt))throw Error("تأیید دریافت سفارش معتبر نیست.");receipt={source:"customer_confirmation",receivedAt:r.receivedAt};}
 let issue:ArtistShipment["issue"]=null;
 if(s.issue!==null){const i=record(s.issue);
  const kind=text(i.kind), description=text(i.description);
  if(!kind||!description||!["open","in_review","closed"].includes(String(i.status))||!(i.resolution===null||text(i.resolution))||!(i.resolutionSummary===null||text(i.resolutionSummary)))throw Error("گزارش مشکل مرسوله معتبر نیست.");
  let refundReview:NonNullable<ArtistShipment["issue"]>["refundReview"]=null;
  if(i.refundReview!==null){const r=record(i.refundReview);
   if(!["approved","rejected"].includes(String(r.decision))||!(r.amountToman===null||text(r.amountToman))||!isoDate(r.reviewedAt)||r.executionStatus!=="not_executed")throw Error("نتیجهٔ بررسی مرسوله معتبر نیست.");
   refundReview={decision:r.decision as "approved"|"rejected",amountToman:r.amountToman as string|null,reviewedAt:r.reviewedAt,executionStatus:"not_executed"};
  }
  issue={kind,description,status:i.status as "open"|"in_review"|"closed",resolution:i.resolution as string|null,resolutionSummary:i.resolutionSummary as string|null,refundReview};
 }
 return {id,customerVersion,status:"reported_dispatched",source:"artist_report",carrierVerified:false,carrierName,trackingCode,reportedAt:s.reportedAt,receipt,issue};
}
export function parseArtistOrderDetail(value:unknown):ArtistOrderDetail{
 const raw=record(value);
 const base=parseArtistOrders({page:1,pageSize:1,hasMore:false,items:[value]}).items[0]!;
 if(!raw||!Array.isArray(raw.history))throw Error("جزئیات سفارش معتبر نیست.");
 const address=record(raw.shippingAddress);
 const keys=["recipientName","recipientPhone","province","city","postalCode","fullAddress"] as const;
 if(keys.some(k=>!text(address[k])||!String(address[k]).trim()))throw Error("نشانی ارسال سفارش معتبر نیست.");
 const history:ArtistOrderHistory[]=[];
 for(const rawEvent of raw.history){const e=record(rawEvent);
  const version=integer(e.version);
  if(!version||!statuses.includes(e.fromStatus as ArtistOrderStatus)||!statuses.includes(e.toStatus as ArtistOrderStatus)||!isoDate(e.createdAt))throw Error("تاریخچه آماده‌سازی معتبر نیست.");
  history.push({version,fromStatus:e.fromStatus as ArtistOrderStatus,toStatus:e.toStatus as ArtistOrderStatus,createdAt:e.createdAt});
 }
 return {...base,shippingAddress:Object.fromEntries(keys.map(k=>[k,address[k]])) as ArtistShippingAddress,history,shipment:parseArtistShipment(raw.shipment)};
}
async function requestJson(path:string,body?:unknown):Promise<unknown>{
 const response=await fetch(path,{method:body===undefined?"GET":"POST",cache:"no-store",...(body===undefined?{}:{headers:{"Content-Type":"application/json"},body:JSON.stringify(body)})});
 if(!response.ok){
  if(response.status===409)throw Error("وضعیت سفارش تغییر کرده است. جزئیات را تازه‌سازی کنید و سپس دوباره تصمیم بگیرید.");
  if(response.status===401||response.status===403)throw Error("نشست یا مجوز هنرمند برای این عملیات معتبر نیست.");
  if(response.status===404)throw Error("سفارش پیدا نشد یا دیگر قابل اجرا نیست.");
  throw Error("عملیات سفارش ثبت نشد. ابتدا جزئیات را تازه‌سازی کنید.");
 }
 return response.json();
}
export async function requestArtistOrder(id:string):Promise<ArtistOrderDetail>{
 if(!uuid.test(id))throw Error("شناسه سفارش معتبر نیست.");
 return parseArtistOrderDetail(await requestJson("/api/artist/orders/"+id));
}
export async function advanceArtistPreparation(id:string,version:number,status:ArtistOrderStatus):Promise<ArtistOrderDetail>{
 if(!uuid.test(id)||!Number.isSafeInteger(version)||version<0||version>=2147483647||!statuses.slice(1).includes(status))throw Error("فرمان آماده‌سازی معتبر نیست.");
 return parseArtistOrderDetail(await requestJson("/api/artist/orders/"+id+"/preparation",{version,status}));
}
export async function reportArtistShipment(id:string,version:number,carrierName:string,trackingCode:string):Promise<ArtistOrderDetail>{
 if(!uuid.test(id)||!Number.isSafeInteger(version)||version<0||version>=2147483647)throw Error("فرمان ارسال معتبر نیست.");
 return parseArtistOrderDetail(await requestJson("/api/artist/orders/"+id+"/shipment",{version,carrierName,trackingCode}));
}
