import {authenticatedProxy} from "../../../../server/api-proxy";
import {NextRequest} from "next/server";
export async function GET(request:NextRequest){
 if(request.nextUrl.searchParams.size>0)return Response.json({error:"invalid-query"},{status:400,headers:{"Cache-Control":"no-store"}});
 return authenticatedProxy(request,"/api/v1/admin/product-reviews");
}