import {NextResponse,type NextRequest} from "next/server";
import {authenticatedProxy,jsonBody,rejectCrossOriginMutation} from "../../../../../../server/api-proxy";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const statuses=["accepted","preparing","packaging","ready_for_dispatch"];
function invalid(){return NextResponse.json({error:"invalid-body"},{status:400,headers:{"Cache-Control":"no-store"}});}
export async function POST(request:NextRequest,{params}:{params:Promise<{id:string}>}){
 const denied=rejectCrossOriginMutation(request);if(denied)return denied;
 const {id}=await params;if(!uuid.test(id))return NextResponse.json({error:"not-found"},{status:404,headers:{"Cache-Control":"no-store"}});
 const raw=await jsonBody(request,2048);if(!raw)return invalid();
 let value:unknown;try{value=JSON.parse(raw);}catch{return invalid();}
 if(!value||typeof value!=="object"||Array.isArray(value))return invalid();
 const body=value as Record<string,unknown>,keys=Object.keys(body);
 if(keys.length!==2||keys.some(k=>!["version","status"].includes(k))||typeof body.version!=="number"||!Number.isSafeInteger(body.version)||body.version<0||body.version>=2147483647||typeof body.status!=="string"||!statuses.includes(body.status))return invalid();
 return authenticatedProxy(request,"/api/v1/artist/orders/"+id.toLowerCase()+"/preparation",{method:"POST",body:JSON.stringify(body)});
}
