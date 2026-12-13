import { NextResponse, type NextRequest } from "next/server";
import { authenticatedProxy } from "../../../../../../server/api-proxy";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export async function GET(request:NextRequest,{params}:{params:Promise<{orderId:string}>}){
 const {orderId}=await params;
 if(!uuid.test(orderId))return NextResponse.json({error:"not-found"},{status:404,headers:{"Cache-Control":"no-store"}});
 return authenticatedProxy(request,"/api/v1/artist/finance/orders/"+orderId.toLowerCase());
}
