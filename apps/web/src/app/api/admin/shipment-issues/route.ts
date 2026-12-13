import { NextResponse, type NextRequest } from "next/server";
import { authenticatedProxy } from "../../../../server/api-proxy";

function query(request:NextRequest):string|null {
  const p=request.nextUrl.searchParams;
  if([...p.keys()].some(k=>!["status","page","pageSize"].includes(k)||p.getAll(k).length!==1))return null;
  const status=p.get("status");
  if(status!==null&&!["open","in_review","closed"].includes(status))return null;
  const page=p.get("page")??"1",size=p.get("pageSize")??"20";
  if(!/^[1-9][0-9]{0,3}$/.test(page)||!/^[1-9][0-9]{0,2}$/.test(size))return null;
  const n=Number(page),s=Number(size);
  if(!Number.isSafeInteger(n)||n>1000||!Number.isSafeInteger(s)||s>50)return null;
  const result=new URLSearchParams({page:String(n),pageSize:String(s)});
  if(status)result.set("status",status);
  return "?"+result.toString();
}
export async function GET(request:NextRequest){
  const q=query(request);
  if(q===null)return NextResponse.json({error:"invalid-query"},{status:400,headers:{"Cache-Control":"no-store"}});
  return authenticatedProxy(request,"/api/v1/admin/shipment-issues"+q);
}
