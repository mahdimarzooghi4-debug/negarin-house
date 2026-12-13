import {NextRequest} from "next/server";
import {authenticatedProxy,jsonBody,rejectCrossOriginMutation} from "../../../../../../server/api-proxy";
import {isUuid} from "../../../../../../server/negarin-api";
export async function POST(request:NextRequest,{params}:{params:Promise<{id:string;action:string}>}){
 const forbidden=rejectCrossOriginMutation(request);if(forbidden)return forbidden;
 const {id,action}=await params;
 if(!isUuid(id)||!(action==="approve"||action==="request-changes"))return Response.json({error:"not-found"},{status:404,headers:{"Cache-Control":"no-store"}});
 const body=await jsonBody(request,4096);
 if(body===null)return Response.json({error:"invalid-body"},{status:400,headers:{"Cache-Control":"no-store"}});
 return authenticatedProxy(request,"/api/v1/admin/product-reviews/"+id.toLowerCase()+"/"+action,{method:"POST",body});
}