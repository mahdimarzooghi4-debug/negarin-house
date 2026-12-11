import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET as report } from "../app/api/supporting-organization/support-report/route";
import { GET as activity } from "../app/api/supporting-organization/support-activity/route";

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
});
