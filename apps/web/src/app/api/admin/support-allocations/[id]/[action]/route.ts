import { NextResponse, type NextRequest } from "next/server";
import { authenticatedProxy, jsonBody, rejectCrossOriginMutation } from "../../../../../../server/api-proxy";

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const operations=["reserve","consume","release","reverse"] as const;
function invalid(){return NextResponse.json({error:"invalid-body"},{status:400,headers:{"Cache-Control":"no-store"}});}
function validReason(value:unknown):value is string {
 return typeof value==="string"&&!!value.trim()&&value.trim().length<=2000&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(value);
}
export async function POST(request:NextRequest,{params}:{params:Promise<{id:string;action:string}>}){
 const crossOrigin=rejectCrossOriginMutation(request);if(crossOrigin)return crossOrigin;
 const {id,action}=await params;
 if(!uuid.test(id)||!operations.includes(action as typeof operations[number]))return NextResponse.json({error:"not-found"},{status:404,headers:{"Cache-Control":"no-store"}});
 const body=await jsonBody(request,8192);
 if(!body||typeof body!=="object"||Array.isArray(body))return invalid();
 const value=body as Record<string,unknown>;
 const expected=action==="reserve"?["version","reason","serviceRequestId"]:["version","reason"];
 if(Object.keys(value).length!==expected.length||Object.keys(value).some(key=>!expected.includes(key)))return invalid();
 if(typeof value.version!=="number"||!Number.isSafeInteger(value.version)||value.version<0||!validReason(value.reason))return invalid();
 if(action==="reserve"&&(typeof value.serviceRequestId!=="string"||!uuid.test(value.serviceRequestId)))return invalid();
 const suffix=action as typeof operations[number];
 return authenticatedProxy(request,"/api/v1/admin/support-allocations/"+id.toLowerCase()+"/"+suffix,{method:"POST",body:JSON.stringify(value)});
}
