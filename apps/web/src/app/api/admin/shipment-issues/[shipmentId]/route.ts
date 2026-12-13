import { NextResponse, type NextRequest } from "next/server";
import { authenticatedProxy, jsonBody, rejectCrossOriginMutation } from "../../../../../server/api-proxy";

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function invalid(){return NextResponse.json({error:"invalid-body"},{status:400,headers:{"Cache-Control":"no-store"}});}
function validSummary(v:unknown):v is string{return typeof v==="string"&&!!v.trim()&&v.trim().length<=2000&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(v);}
export async function GET(request:NextRequest,{params}:{params:Promise<{shipmentId:string}>}){
  const {shipmentId}=await params;
  if(!uuid.test(shipmentId))return NextResponse.json({error:"not-found"},{status:404,headers:{"Cache-Control":"no-store"}});
  return authenticatedProxy(request,"/api/v1/admin/shipment-issues/"+shipmentId.toLowerCase());
}
export async function POST(request:NextRequest,{params}:{params:Promise<{shipmentId:string}>}){
  const denied=rejectCrossOriginMutation(request);if(denied)return denied;
  const {shipmentId}=await params;
  if(!uuid.test(shipmentId))return NextResponse.json({error:"not-found"},{status:404,headers:{"Cache-Control":"no-store"}});
  const raw=await jsonBody(request,8192);if(!raw)return invalid();
  let value:unknown;try{value=JSON.parse(raw);}catch{return invalid();}
  if(!value||typeof value!=="object"||Array.isArray(value))return invalid();
  const body=value as Record<string,unknown>,keys=Object.keys(body);
  if(typeof body.version!=="number"||!Number.isSafeInteger(body.version)||body.version<0||
    !["in_review","closed"].includes(body.status as string)||!validSummary(body.summary))return invalid();
  const expected=body.status==="closed"?["version","status","summary","resolution"]:["version","status","summary"];
  if(keys.length!==expected.length||keys.some(k=>!expected.includes(k)))return invalid();
  if(body.status==="closed"&&!["customer_follow_up_complete","referred_for_refund_review"].includes(body.resolution as string))return invalid();
  return authenticatedProxy(request,"/api/v1/admin/shipment-issues/"+shipmentId.toLowerCase()+"/status",{method:"POST",body:JSON.stringify(body)});
}
