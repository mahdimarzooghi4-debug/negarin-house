import {NextResponse,type NextRequest} from "next/server";
import {authenticatedProxy,jsonBody,rejectCrossOriginMutation} from "../../../../server/api-proxy";

export async function GET(request:NextRequest) {
  return authenticatedProxy(request,"/api/v1/customer/cart"+request.nextUrl.search);
}

export async function DELETE(request:NextRequest) {
  const forbidden=rejectCrossOriginMutation(request);if(forbidden)return forbidden;
  const fail=()=>NextResponse.json({error:"invalid-command"},{status:400,headers:{"Cache-Control":"no-store"}});
  if(request.nextUrl.searchParams.size!==0)return fail();
  const raw=await jsonBody(request,128);
  if(raw===null)return fail();
  const parsed:unknown=JSON.parse(raw);
  if(!parsed||typeof parsed!=="object"||Array.isArray(parsed)||Object.keys(parsed).length!==1||!("version" in parsed)||
    typeof parsed.version!=="number"||!Number.isInteger(parsed.version)||parsed.version<0||parsed.version>=2_147_483_647)return fail();
  return authenticatedProxy(request,"/api/v1/customer/cart",{method:"DELETE",body:JSON.stringify({version:parsed.version})});
}
