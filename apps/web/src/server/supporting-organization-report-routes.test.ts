import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET as report } from "../app/api/supporting-organization/support-report/route";
import { GET as activity } from "../app/api/supporting-organization/support-activity/route";
import { GET as artistReport } from "../app/api/artist/support-report/route";
import { GET as artistActivity } from "../app/api/artist/support-activity/route";
import { GET as adminReport } from "../app/api/admin/support-report/route";
import { GET as adminActivity } from "../app/api/admin/support-activity/route";

afterEach(() => vi.unstubAllGlobals());
const token = "A".repeat(43);
function request(url: string, withSession = true) {
  return new NextRequest("https://web.example" + url, {
    headers: withSession ? { cookie: "negarin_session=" + token } : {}
  });
}

describe("supporting organization report API boundary", () => {
  it("forwards the summary with the server-held session and no-store response", async () => {
    const upstream = vi.fn(async (url: string, init: RequestInit) => {
      expect(String(url)).toContain("/api/v1/supporting-organization/support-report");
      expect(new Headers(init.headers).get("authorization")).toBe("Bearer " + token);
      return new Response('{"totals":{"programs":0,"relationships":0}}', {
        status: 200,
        headers: { "content-type": "application/json" }
      });
    });
    vi.stubGlobal("fetch", upstream);
    const response = await report(request("/api/supporting-organization/support-report"));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(upstream).toHaveBeenCalledTimes(1);
  });

  it("forwards bounded activity pagination and denies missing sessions", async () => {
    const upstream = vi.fn(async (url: string, init: RequestInit) => {
      expect(String(url)).toContain("/api/v1/supporting-organization/support-activity?page=2&pageSize=25");
      expect(new Headers(init.headers).get("authorization")).toBe("Bearer " + token);
      return new Response('{"page":2,"pageSize":25,"hasMore":false,"items":[]}', {
        status: 200,
        headers: { "content-type": "application/json" }
      });
    });
    vi.stubGlobal("fetch", upstream);
    const response = await activity(request("/api/supporting-organization/support-activity?page=2&pageSize=25"));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(upstream).toHaveBeenCalledTimes(1);

    vi.stubGlobal("fetch", vi.fn());
    const denied = await activity(request("/api/supporting-organization/support-activity", false));
    expect(denied.status).toBe(401);
  });

  it("rejects unknown, duplicate, malformed and oversized pagination before proxying", async () => {
    const upstream = vi.fn();
    vi.stubGlobal("fetch", upstream);
    for (const url of [
      "/api/supporting-organization/support-activity?limit=100",
      "/api/supporting-organization/support-activity?page=0",
      "/api/supporting-organization/support-activity?page=1&page=2",
      "/api/supporting-organization/support-activity?pageSize=51",
      "/api/supporting-organization/support-activity?page=1.5",
      "/api/supporting-organization/support-activity?page=1001"
    ]) {
      const response = await activity(request(url));
      expect(response.status).toBe(400);
      expect(response.headers.get("cache-control")).toBe("no-store");
    }
    expect(upstream).not.toHaveBeenCalled();
  });

  it("keeps artist and admin reporting paths role-scoped at the API boundary", async () => {
    const upstream = vi.fn(async (url: string, init: RequestInit) => {
      expect(new Headers(init.headers).get("authorization")).toBe("Bearer " + token);
      return new Response('{"ok":true}', { status: 200, headers: { "content-type": "application/json" } });
    });
    vi.stubGlobal("fetch", upstream);
    const cases = [
      { handler: artistReport, url: "/api/artist/support-report", path: "/api/v1/artist/support-report" },
      { handler: artistActivity, url: "/api/artist/support-activity?page=3&pageSize=10", path: "/api/v1/artist/support-activity?page=3&pageSize=10" },
      { handler: adminReport, url: "/api/admin/support-report", path: "/api/v1/admin/support-report" },
      { handler: adminActivity, url: "/api/admin/support-activity?page=1&pageSize=50", path: "/api/v1/admin/support-activity?page=1&pageSize=50" }
    ];
    for (const item of cases) {
      const response = await item.handler(request(item.url));
      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(upstream.mock.calls.some(call => String(call[0]).includes(item.path))).toBe(true);
    }
    expect(upstream).toHaveBeenCalledTimes(cases.length);
  });

});
