import { NextResponse, type NextRequest } from "next/server";
import { authenticatedProxy } from "../../../../server/api-proxy";

function pageQuery(request: NextRequest): string | null {
  const params = request.nextUrl.searchParams;
  if ([...params.keys()].some(key => (key !== "page" && key !== "pageSize") || params.getAll(key).length !== 1)) return null;
  const page = params.get("page") ?? "1";
  const pageSize = params.get("pageSize") ?? "20";
  if (!/^[1-9][0-9]{0,3}$/.test(page) || !/^[1-9][0-9]{0,2}$/.test(pageSize)) return null;
  const parsedPage = Number(page);
  const parsedPageSize = Number(pageSize);
  if (!Number.isSafeInteger(parsedPage) || parsedPage > 1000 || !Number.isSafeInteger(parsedPageSize) || parsedPageSize > 50) return null;
  return "?page=" + parsedPage + "&pageSize=" + parsedPageSize;
}

export async function GET(request: NextRequest) {
  const query = pageQuery(request);
  if (query === null) {
    return NextResponse.json({ error: "invalid-query" }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }
  return authenticatedProxy(request, "/api/v1/supporting-organization/support-activity" + query);
}
