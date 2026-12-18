import {NextResponse,type NextRequest} from "next/server";
import {authenticatedProxy,rejectCrossOriginMutation} from "../../../../../../server/api-proxy";
import {isUuid} from "../../../../../../server/negarin-api";

const headers={"Cache-Control":"no-store"};
export async function POST(request:NextRequest,{params}:{params:Promise<{id:string}>}){
 const forbidden=rejectCrossOriginMutation(request);if(forbidden)return forbidden;
 const {id}=await params;
 if(!isUuid(id))return NextResponse.json({error:"not-found"},{status:404,headers});
 if(request.body!==null||request.nextUrl.searchParams.size!==0)return NextResponse.json({error:"invalid-command"},{status:400,headers});
 return authenticatedProxy(request,"/api/v1/artist/products/"+id.toLowerCase()+"/archive",{method:"POST"});
}
