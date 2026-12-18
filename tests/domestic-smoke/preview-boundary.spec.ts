import { expect, test } from "@playwright/test";

test("preview-off domestic runtime advertises no export shell or sample panels", async ({ page, request }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "شریک صادراتی" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "همکار خدمات" })).toHaveAttribute("href", "/service-partner");
  await expect(page.getByRole("link", { name: "مشتری" })).toHaveAttribute("href", "/customer");

  for (const screen of [
    "admin", "artist", "artist-mobile", "corporate-buyer", "customer-mobile",
    "customer-web", "export-partner", "service-partner", "supporting-organization",
    "export-partner/fr-dashboard?canvas=1", "export-partner/ar-order-draft"
  ]) {
    const response = await request.get("/preview/" + screen, { maxRedirects: 0 });
    expect(response.status(), screen).toBe(404);
    expect(response.headers()["cache-control"], screen).toContain("no-store");
    expect(await response.text(), screen).toBe("");
  }

  const refused = await page.goto("/preview/export-partner/fr-dashboard?canvas=1");
  expect(refused?.status()).toBe(404);
  await expect(page.locator(".export-partner-design")).toHaveCount(0);
  expect((await request.get("/partner/fr")).status()).toBe(200);
  expect((await request.get("/service-partner/assigned-requests")).status()).toBe(200);
});
