import {NextResponse,type NextRequest} from "next/server";
import {sessionTokenFromRequest,unauthorized} from "../../../../../../server/api-proxy";
import {negarinFetch} from "../../../../../../server/negarin-api";
import {isUuid} from "../../../../../../features/corporate-buyer/live-data";
import {projectArtistInventoryHistory} from "../../../../../../features/artist-mobile/inventory-history-data";

const headers={"Cache-Control":"no-store"};
const error=(status:number)=>NextResponse.json({error:"not-available"},{status,headers});
export async function GET(request:NextRequest,{params}:{params:Promise<{id:string}>}){
 const {id}=await params;
 if(!isUuid(id))return error(404);
 const token=sessionTokenFromRequest(request);
 if(!token)return unauthorized();
 try{
  const result=await negarinFetch("/api/v1/artist/products/"+id.toLowerCase()+"/inventory-history",token,{method:"GET"},request.headers.get("x-request-id"));
  if(result.status===401)return unauthorized(true);
  if(result.status===403||result.status===404)return error(result.status);
  if(!result.ok)return error(503);
  const history=projectArtistInventoryHistory(await result.json(),id);
  return history?NextResponse.json(history,{headers}):error(503);
 }catch{return error(503);}
}
