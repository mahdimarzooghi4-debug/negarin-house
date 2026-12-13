import {test,expect} from "@playwright/test";

const cursor="eyJ1cGRhdGVkQXQiOiIyMDI2LTEyLTEzVDEwOjAwOjAwLjAwMFoiLCJpZCI6IjAwMDAwMDAwLTAwMDAtNDAwMC04MDAwLTAwMDAwMDAwMDAwMDEifQ";
function product(id:string,title:string){
 return {id,title,description:null,publicationStatus:"under_review",imageIds:[],category:null,
  dimensions:null,materials:null,weight:null,color:null,technique:null,careInstructions:null,
  version:1,updatedAt:"2026-12-13T10:00:00.000Z"};
}
test("admin product review queue loads the next cursor page without duplicates",async({page})=>{
 const requests:string[]=[];
 await page.route("**/api/admin/product-reviews**",async route=>{
  const url=new URL(route.request().url()),next=url.searchParams.get("cursor");
  requests.push(url.search);
  expect(url.searchParams.get("limit")).toBe("50");
  if(next===null)return route.fulfill({json:{items:[product("00000000-0000-4000-8000-000000000001","اثر اول")],nextCursor:cursor}});
  expect(next).toBe(cursor);
  return route.fulfill({json:{items:[product("00000000-0000-4000-8000-000000000002","اثر دوم")],nextCursor:null}});
 });
 await page.goto("/admin/product-reviews");
 await expect(page.getByRole("heading",{name:"صف بررسی محصولات"})).toBeVisible();
 await expect(page.getByRole("heading",{name:"اثر اول"})).toBeVisible();
 await page.getByRole("button",{name:"بارگذاری موارد بیشتر"}).click();
 await expect(page.getByRole("heading",{name:"اثر دوم"})).toBeVisible();
 await expect(page.getByRole("button",{name:"بارگذاری موارد بیشتر"})).toHaveCount(0);
 expect(requests).toHaveLength(2);
});
