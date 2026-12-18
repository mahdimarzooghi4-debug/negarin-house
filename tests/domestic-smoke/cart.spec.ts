import { execFileSync } from "node:child_process";
import { expect, test } from "@playwright/test";

test("built domestic customer panel persists its own cart and denies other audiences", async ({ browser, page, request }) => {
  const fixture = JSON.parse(execFileSync(process.execPath, ["apps/api/scripts/domestic-smoke-seed.mjs"], { encoding: "utf8" }));
  const upstream = "http://127.0.0.1:4000/api/v1/customer/cart";

  expect((await request.post("/api/auth/dev-session", {
    headers: { origin: "http://localhost:3100" }, data: { sessionToken: fixture.owner }
  })).status()).toBe(404);
  expect((await request.get("/api/customer/cart")).status()).toBe(401);

  const added = await request.put(upstream + "/items/" + fixture.id, {
    headers: { authorization: `Bearer ${fixture.owner}` }, data: { version: 0, quantity: 2 }
  });
  expect(added.status()).toBe(200);
  expect(await added.json()).toMatchObject({ version: 1, items: [{ productId: fixture.id, quantity: 2 }] });

  for (const [token, expected] of [[fixture.other, 200], [fixture.artist, 403]] as const) {
    const context = await browser.newContext({ baseURL: "http://localhost:3100" });
    try {
      await context.addCookies([{ name: "negarin_session", value: token, url: "http://localhost:3100", httpOnly: true }]);
      const response = await context.request.get("/api/customer/cart");
      expect(response.status()).toBe(expected);
      if (expected === 200) expect(await response.json()).toMatchObject({ items: [] });
      else expect(await response.text()).not.toContain(fixture.id);
    } finally { await context.close(); }
  }

  await page.context().addCookies([{ name: "negarin_session", value: fixture.owner, url: "http://localhost:3100", httpOnly: true }]);
  await page.goto("/customer/cart");
  await expect(page.getByRole("heading", { name: "اثر آزمایشی بسته داخلی" })).toBeVisible();
  page.once("dialog", dialog => void dialog.accept());
  const cleared = page.waitForResponse(r => r.url().endsWith("/api/customer/cart") && r.request().method() === "DELETE");
  await page.getByRole("button", { name: "خالی‌کردن سبد" }).click();
  expect((await cleared).status()).toBe(200);
  await page.reload();
  await expect(page.getByText("سبد خرید شما خالی است.")).toBeVisible();
  const persisted = await request.get(upstream, { headers: { authorization: `Bearer ${fixture.owner}` } });
  expect(await persisted.json()).toMatchObject({ version: 2, items: [] });
});
