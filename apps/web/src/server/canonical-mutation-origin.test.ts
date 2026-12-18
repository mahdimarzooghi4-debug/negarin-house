import { afterEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { rejectCrossOriginMutation } from "./api-proxy";

afterEach(() => vi.unstubAllEnvs());

function request(origin: string) {
  return new NextRequest("http://127.0.0.1:3000/api/customer/cart", {
    method: "DELETE", headers: { origin, host: "forged.example",
      "x-forwarded-host": "forged.example", "x-forwarded-proto": "https" }
  });
}

it("matches only the configured public scheme, host and port, ignoring forwarding headers", () => {
  vi.stubEnv("NEGARIN_WEB_ORIGIN", "https://shop.example:4443");
  expect(rejectCrossOriginMutation(request("https://shop.example:4443"))).toBeNull();
  for (const other of ["https://forged.example", "https://shop.example", "http://shop.example:4443"]) {
    expect(rejectCrossOriginMutation(request(other))?.status).toBe(403);
  }
});

it("fails closed on a configured non-origin, even if the request matches its purported origin", () => {
  for (const invalid of ["", "http://127.0.0.1:3000/path", "http://user@127.0.0.1:3000", "http://127.0.0.1:3000?a=b", "http://*.example", "file:///"]) {
    vi.stubEnv("NEGARIN_WEB_ORIGIN", invalid);
    expect(rejectCrossOriginMutation(request("http://127.0.0.1:3000"))?.status).toBe(403);
  }
});
