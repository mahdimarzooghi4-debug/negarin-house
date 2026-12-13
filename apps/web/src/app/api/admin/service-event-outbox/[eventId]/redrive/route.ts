import { NextResponse, type NextRequest } from "next/server";
import { authenticatedProxy, jsonBody, rejectCrossOriginMutation } from "../../../../../../server/api-proxy";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function invalid(){return NextResponse.json({error:"invalid-body"},{status:400,headers:{"Cache-Control":"no-store"}});}
export async function POST(request:NextRequest,{params}:{params:Promise<{eventId:string}>}){
 const denied=rejectCrossOriginMutation(request);if(denied)return denied;
 const {eventId}=await params;
 if(!uuid.test(eventId))return NextResponse.json({error:"not-found"},{status:404,headers:{"Cache-Control":"no-store"}});
 const raw=await jsonBody(request,8192);if(!raw)return invalid();
 let parsed:unknown;try{parsed=JSON.parse(raw);}catch{return invalid();}
 if(!parsed||typeof parsed!=="object"||Array.isArray(parsed))return invalid();
 const body=parsed as Record<string,unknown>,keys=Object.keys(body);
 const expected=["generation","failedAt","idempotencyKey","reason"];
 if(keys.length!==expected.length||keys.some(k=>!expected.includes(k)))return invalid();
 if(typeof body.generation!=="number"||!Number.isInteger(body.generation)||body.generation<0||body.generation>=2147483647||
   typeof body.failedAt!=="string"||!Number.isFinite(Date.parse(body.failedAt))||new Date(body.failedAt).toISOString()!==body.failedAt||
   typeof body.idempotencyKey!=="string"||!uuid.test(body.idempotencyKey)||
   typeof body.reason!=="string"||!body.reason.trim()||body.reason.trim().length>1000||
   /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(body.reason))return invalid();
 return authenticatedProxy(request,"/api/v1/admin/service-event-outbox/"+eventId.toLowerCase()+"/redrive",{method:"POST",body:JSON.stringify(body)});
}
