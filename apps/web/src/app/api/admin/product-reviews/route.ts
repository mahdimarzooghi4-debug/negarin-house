import {authenticatedProxy} from "../../../../server/api-proxy";
import {NextRequest} from "next/server";
export async function GET(request:NextRequest){
 const params=request.nextUrl.searchParams;
 if([...params.keys()].some(key=>key!=="limit"&&key!=="cursor")||
   params.getAll("limit").length>1||params.getAll("cursor").length>1)
  return Response.json({error:"invalid-query"},{status:400,headers:{"Cache-Control":"no-store"}});
 const limit=params.get("limit"),cursor=params.get("cursor");
 if(limit!==null&&!/^(?:[1-9]\\d?|100)$/.test(limit)||cursor!==null&&(cursor.length>512||!/^[A-Za-z0-9_-]+$/.test(cursor)))
  return Response.json({error:"invalid-query"},{status:400,headers:{"Cache-Control":"no-store"}});
 const query=new URLSearchParams();
 if(limit!==null)query.set("limit",limit);
 if(cursor!==null)query.set("cursor",cursor);
 const suffix=query.size?("?"+query.toString()):"";
 return authenticatedProxy(request,"/api/v1/admin/product-reviews"+suffix);
}
