import { NextResponse, type NextRequest } from "next/server";
import { authenticatedProxy } from "../../../../../server/api-proxy";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function query(request:NextRequest):string|null{
 const p=request.nextUrl.searchParams;
 if([...p.keys()].some(k=>(k!=="page"&&k!=="artistUserId")||p.getAll(k).length!==1))return null;
 const page=p.get("page")??"1",artist=p.get("artistUserId");
 if(!/^[1-9][0-9]{0,3}$/.test(page))return null;
 const n=Number(page);if(!Number.isSafeInteger(n)||n>1000)return null;
 if(artist!==null&&!uuid.test(artist))return null;
 return "?page="+n+"&pageSize=20"+(artist?"&artistUserId="+artist.toLowerCase():"");
}
export async function GET(request:NextRequest){
 const q=query(request);
 if(q===null)return NextResponse.json({error:"invalid-query"},{status:400,headers:{"Cache-Control":"no-store"}});
 return authenticatedProxy(request,"/api/v1/admin/domestic-finance/orders"+q);
}
