import { NextResponse, type NextRequest } from "next/server";
import { authenticatedProxy } from "../../../../../server/api-proxy";

function query(request:NextRequest):string|null {
 const p=request.nextUrl.searchParams;
 if([...p.keys()].some(k=>(k!=="page"&&k!=="pageSize")||p.getAll(k).length!==1))return null;
 const page=p.get("page")??"1",size=p.get("pageSize")??"20";
 if(!/^[1-9][0-9]{0,3}$/.test(page)||!/^[1-9][0-9]{0,2}$/.test(size))return null;
 const n=Number(page),s=Number(size);
 if(!Number.isSafeInteger(n)||n>1000||!Number.isSafeInteger(s)||s>50)return null;
 return "?page="+n+"&pageSize="+s;
}
export async function GET(request:NextRequest){
 const q=query(request);
 if(q===null)return NextResponse.json({error:"invalid-query"},{status:400,headers:{"Cache-Control":"no-store"}});
 return authenticatedProxy(request,"/api/v1/admin/payment-reconciliation"+q);
}
