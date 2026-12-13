import { NextResponse, type NextRequest } from "next/server";
import { authenticatedProxy, jsonBody, rejectCrossOriginMutation } from "../../../../../../server/api-proxy";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export async function POST(request:NextRequest,{params}:{params:Promise<{id:string}>}){
 const crossOrigin=rejectCrossOriginMutation(request);if(crossOrigin)return crossOrigin;
 const {id}=await params;
 if(!uuid.test(id))return NextResponse.json({error:"not-found"},{status:404,headers:{"Cache-Control":"no-store"}});
 const body=await jsonBody(request,8*1024);
 if(body===null)return NextResponse.json({error:"invalid-body"},{status:400,headers:{"Cache-Control":"no-store"}});
 return authenticatedProxy(request,"/api/v1/supporting-organization/support-programs/"+id.toLowerCase()+"/relationships",{method:"POST",body});
}
