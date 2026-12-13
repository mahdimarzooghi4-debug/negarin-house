import {NextRequest} from "next/server";
import {authenticatedProxy} from "../../../../../../server/api-proxy";
import {isUuid} from "../../../../../../server/negarin-api";
export async function GET(request:NextRequest,{params}:{params:Promise<{id:string}>}){
 const {id}=await params;
 if(!isUuid(id))return Response.json({error:"not-found"},{status:404,headers:{"Cache-Control":"no-store"}});
 if(request.nextUrl.searchParams.size>0)return Response.json({error:"invalid-query"},{status:400,headers:{"Cache-Control":"no-store"}});
 return authenticatedProxy(request,"/api/v1/admin/product-reviews/"+id.toLowerCase()+"/history");
}