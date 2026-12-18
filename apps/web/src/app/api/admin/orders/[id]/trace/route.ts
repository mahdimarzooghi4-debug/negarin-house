import { NextResponse, type NextRequest } from "next/server";
import { sessionTokenFromRequest, unauthorized } from "../../../../../../server/api-proxy";
import { negarinFetch } from "../../../../../../server/negarin-api";
import { isTraceOrderId, summarizeDomesticOrderTrace } from "../../../../../../features/admin/domestic-order-trace-data";

const headers = { "Cache-Control": "no-store" };
const error = (status: number) => NextResponse.json({ error: "not-available" }, { status, headers });

export async function GET(request: NextRequest, { params }: { params: Promise<{id:string}> }) {
 const {id} = await params;
 if (!isTraceOrderId(id)) return error(404);
 const token = sessionTokenFromRequest(request);
 if (!token) return unauthorized();
 try {
  const response = await negarinFetch("/api/v1/admin/orders/" + id.toLowerCase() + "/trace", token, { method: "GET" }, request.headers.get("x-request-id"));
  if (response.status === 401) return unauthorized(true);
  if (response.status === 403 || response.status === 404) return error(response.status);
  if (!response.ok) return error(503);
  const summary = summarizeDomesticOrderTrace(await response.json(), id);
  return summary ? NextResponse.json(summary, { headers }) : error(503);
 } catch {
  return error(503);
 }
}
