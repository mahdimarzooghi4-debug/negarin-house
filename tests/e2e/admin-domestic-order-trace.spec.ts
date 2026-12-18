import { expect, test } from "@playwright/test";

const orderId="6ecbe8a8-19b1-42b8-a773-0bd83d4b14be";
const artistId="6ecbe8a8-19b1-42b8-a773-0bd83d4b14bf";
const otherId="6ecbe8a8-19b1-42b8-a773-0bd83d4b14c0";
const date="2026-10-04T10:00:00.000Z";
const row={orderId,artistUserId:artistId,currency:"toman",createdAt:date,paidAt:date,preparationStatus:"ready_for_dispatch",
 customerReceiptConfirmed:true,merchandiseSubtotalToman:"1",approvedRefundToman:"0",remainingMerchandiseToman:"1",reviewableForSettlementToman:"1",
 commissionToman:"0",shippingAllocationToman:null,recordedRefundExecutedToman:"0",recordedSettledToman:"0",settlementStatus:"awaiting_finance_review",holds:[],items:[]};
const trace={orderId,status:"placed",paymentStatus:"paid",artistGroups:1,dispatchReports:1,customerReceipts:1,unresolvedIssues:0};

test("existing domestic order detail reads only the selected trace and clears denied or mismatched results",async({page})=>{
 await page.route(url=>url.pathname==="/api/admin/domestic-finance/orders",route=>route.fulfill({json:{
  page:1,pageSize:20,hasMore:false,items:[row],pageTotals:{merchandiseSubtotalToman:"1",approvedRefundToman:"0",reviewableForSettlementToman:"1"}
 }}));
 await page.route("**/api/admin/domestic-finance/orders/"+orderId+"/artists/"+artistId,route=>route.fulfill({json:row}));
 let reads=0;
 await page.route("**/api/admin/orders/"+orderId+"/trace",async route=>{
  expect(route.request().method()).toBe("GET");
  const count=++reads;
  if(count===1)return route.fulfill({json:trace});
  if(count===2)return route.fulfill({json:{...trace,orderId:otherId}});
  return route.fulfill({status:403,json:{error:"not-available"}});
 });
 await page.goto("/admin/domestic-finance");
 await page.getByRole("button",{name:"مشاهدهٔ اقلام و جزئیات"}).click();
 const panel=page.getByRole("region",{name:"ردپای عملیاتی همین سفارش"});
 await expect(panel).toBeVisible();
 expect(reads).toBe(0);
 await panel.getByRole("button",{name:"مشاهدهٔ ردپای سفارش"}).click();
 await expect(panel.getByText("تأیید دریافت توسط مشتری",{exact:true})).toBeVisible();
 await panel.getByRole("button",{name:"تازه‌سازی ردپای سفارش"}).click();
 await expect(panel).toContainText("ردپای این سفارش در دسترس نیست");
 await expect(panel.getByText("تأیید دریافت توسط مشتری",{exact:true})).toHaveCount(0);
 await panel.getByRole("button",{name:"مشاهدهٔ ردپای سفارش"}).click();
 await expect(panel).toContainText("مشاهدهٔ ردپای سفارش به دسترسی حوزهٔ سفارش‌ها نیاز دارد");
 expect(reads).toBe(3);
});
