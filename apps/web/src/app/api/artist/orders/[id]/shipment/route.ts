import {NextResponse,type NextRequest} from "next/server";
import {authenticatedProxy,jsonBody,rejectCrossOriginMutation} from "../../../../../../server/api-proxy";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const controls=/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u;
function invalid(){return NextResponse.json({error:"invalid-body"},{status:400,headers:{"Cache-Control":"no-store"}});}
export async function POST(request:NextRequest,{params}:{params:Promise<{id:string}>}){
 const denied=rejectCrossOriginMutation(request);if(denied)return denied;
 const {id}=await params;if(!uuid.test(id))return NextResponse.json({error:"not-found"},{status:404,headers:{"Cache-Control":"no-store"}});
 const raw=await jsonBody(request,4096);if(!raw)return invalid();
 let value:unknown;try{value=JSON.parse(raw);}catch{return invalid();}
 if(!value||typeof value!=="object"||Array.isArray(value))return invalid();
 const body=value as Record<string,unknown>,keys=Object.keys(body);
 if(keys.length!==3||keys.some(k=>!["version","carrierName","trackingCode"].includes(k))||typeof body.version!=="number"||!Number.isSafeInteger(body.version)||body.version<0||body.version>=2147483647||typeof body.carrierName!=="string"||typeof body.trackingCode!=="string"||controls.test(body.carrierName+body.trackingCode))return invalid();
 const carrierName=body.carrierName.trim(),trackingCode=body.trackingCode.trim();
 if(!carrierName||carrierName.length>100||trackingCode.length>100||!/^[A-Za-z0-9۰-۹٠-٩-]+$/.test(trackingCode))return invalid();
 return authenticatedProxy(request,"/api/v1/artist/orders/"+id.toLowerCase()+"/shipment",{method:"POST",body:JSON.stringify(body)});
}
