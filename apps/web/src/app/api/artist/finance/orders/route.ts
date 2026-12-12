import { NextResponse, type NextRequest } from "next/server";
import { authenticatedProxy } from "../../../../../server/api-proxy";
function page(request:NextRequest):number|null{
 const p=request.nextUrl.searchParams;
 if([...p.keys()].some(k=>k!=="page"||p.getAll(k).length!==1))return null;
 const value=p.get("page")??"1";
 if(!/^[1-9][0-9]{0,3}$/.test(value))return null;
 const n=Number(value);
 return Number.isSafeInteger(n)&&n<=1000?n:null;
}
export async function GET(request:NextRequest){
 const n=page(request);
 if(n===null)return NextResponse.json({error:"invalid-query"},{status:400,headers:{"Cache-Control":"no-store"}});
 return authenticatedProxy(request,"/api/v1/artist/finance/orders?page="+n+"&pageSize=20");
}
