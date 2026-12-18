import {expect,test} from "@playwright/test";

const id="6ecbe8a8-19b1-42b8-a773-0bd83d4b14be";
const cart=(version:number)=>({version,items:[{productId:id,quantity:1,status:"available",
 product:{id,title:"اثر آزمون",priceToman:"1000",coverImageId:null},lineSubtotalToman:"1000"}],subtotalToman:"1000",canCheckout:true});
const empty=(version:number)=>({version,items:[],subtotalToman:"0",canCheckout:false});

test("customer cart clears only on confirmation and refuses stale empty responses",async({page})=>{
 let reads=0,commands=0,confirm=false,unexpected=0;
 page.on("dialog",dialog=>void (confirm?dialog.accept():dialog.dismiss()));
 page.on("request",r=>{if(/\/api\/customer\/orders|\/api\/.*payment/.test(new URL(r.url()).pathname))unexpected++;});
 await page.route("**/api/customer/cart",route=>{
  if(route.request().method()==="GET")return route.fulfill({json:cart(++reads===1?3:5)});
  expect(route.request().method()).toBe("DELETE");
  const attempt=++commands;
  expect(route.request().postDataJSON()).toEqual({version:attempt===1?3:5});
  return route.fulfill({json:empty(attempt===1?3:6)});
 });
 await page.goto("/customer/cart");
 const action=page.getByRole("button",{name:"خالی‌کردن سبد"});
 await action.click();
 expect(commands).toBe(0);
 await expect(page.getByRole("heading",{name:"اثر آزمون"})).toBeVisible();
 confirm=true;
 await action.click();
 await expect(page.getByRole("alert").filter({hasText:"خالی‌شدن سبد تأیید نشد"})).toBeVisible();
 await expect(page.getByText("سبد خرید شما خالی است.")).toHaveCount(0);
 await page.getByRole("button",{name:"تازه‌سازی سبد"}).click();
 await action.click();
 await expect(page.getByText("سبد خرید شما خالی است.")).toBeVisible();
 await expect(page.getByRole("button",{name:"انتخاب آدرس"})).toBeDisabled();
 expect(commands).toBe(2);expect(unexpected).toBe(0);
});
