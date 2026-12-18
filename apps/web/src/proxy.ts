import { NextResponse } from "next/server";

// Cut off preview requests before streamed layouts can emit an HTTP 200 shell.
export function proxy() {
  if (process.env.NODE_ENV === "production" && process.env.NEGARIN_UI_PREVIEW !== "1") {
    return new NextResponse(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });
  }
  return NextResponse.next();
}

export const config = { matcher: ["/preview/:path*"] };
