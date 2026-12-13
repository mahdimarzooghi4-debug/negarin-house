import { NextResponse, type NextRequest } from "next/server";
import { authenticatedProxy, jsonBody, rejectCrossOriginMutation } from "../../../../../../server/api-proxy";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function invalid(){return NextResponse.json({error:"invalid-body"},{status:400,headers:{"Cache-Control":"no-store"}});}
function validReason(v:unknown):v is string{return typeof v==="string"&&!!v.trim()&&v.trim().length<=2000&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(v);}
export async function GET(request:NextRequest,{params}:{params:Promise<{shipmentId:string}>}){
 const {shipmentId}=await params;
 if(!uuid.test(shipmentId))return NextResponse.json({error:"not-found"},{status:404,headers:{"Cache-Control":"no-store"}});
 return authenticatedProxy(request,"/api/v1/admin/refund-reviews/"+shipmentId.toLowerCase());
}
export async function POST(request:NextRequest,{params}:{params:Promise<{shipmentId:string}>}){
 const denied=rejectCrossOriginMutation(request);if(denied)return denied;
 const {shipmentId}=await params;
 if(!uuid.test(shipmentId))return NextResponse.json({error:"not-found"},{status:404,headers:{"Cache-Control":"no-store"}});
 const raw=await jsonBody(request,8192);
 if(!raw)return invalid();
 let value:unknown;try{value=JSON.parse(raw);}catch{return invalid();}
 if(!value||typeof value!=="object"||Array.isArray(value))return invalid();
 const body=value as Record<string,unknown>,keys=Object.keys(body);
 if(!Number.isSafeInteger(body.issueVersion)||typeof body.issueVersion!=="number"||body.issueVersion<0||
   !["approved","rejected"].includes(body.decision as string)||!validReason(body.reason))return invalid();
 const expected=body.decision==="approved"?["issueVersion","decision","amountToman","reason"]:["issueVersion","decision","reason"];
 if(keys.length!==expected.length||keys.some(k=>!expected.includes(k)))return invalid();
 if(body.decision==="approved"&&(typeof body.amountToman!=="string"||! /^[1-9][0-9]{0,22}$/.test(body.amountToman)))return invalid();
 return authenticatedProxy(request,"/api/v1/admin/refund-reviews/"+shipmentId.toLowerCase(),{method:"POST",body:JSON.stringify(body)});
}
