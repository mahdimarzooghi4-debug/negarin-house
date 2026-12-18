import assert from "node:assert/strict";
import { randomInt } from "node:crypto";
import "reflect-metadata";
import { PrismaService } from "./dist/prisma.service.js";
import { IdentityCore } from "./dist/identity-core.js";
import { ActiveContextResolver } from "./dist/active-context.js";

assert.equal(process.env.NEGARIN_DISPOSABLE_CONTAINER_SMOKE, "1");
assert.equal(process.env.DATABASE_URL, "postgresql://negarin_smoke:synthetic_only@database:5432/negarin_smoke?schema=public");
assert.equal(process.env.WEB_URL, "http://web:3000");
assert.equal(process.env.REDIS_URL, "redis://redis:6379");
const api = "http://api:4000/api/v1";
const web = "http://web:3000";
async function awaitOk(url) {
  for (let attempt = 0; attempt < 30; attempt++) {
    try { if ((await fetch(url, { signal: AbortSignal.timeout(2500) })).ok) return; } catch { /* container starting */ }
    await new Promise(resolve => setTimeout(resolve, 2000));
  }
  throw new Error("isolated service never became ready");
}
await awaitOk(api + "/ready");
await awaitOk(web + "/customer/cart");
assert.equal((await fetch(web + "/preview/export-partner/fr-dashboard")).status, 404);
assert.equal((await fetch(web + "/api/customer/cart")).status, 401);

const db = new PrismaService();
const codes = new Map();
const identity = new IdentityCore(db, { async send(phone, code) { codes.set(phone, code); } },
  "isolated-container-fixture-only-not-an-operator-secret");
const contexts = new ActiveContextResolver(db);
async function actor(role, domain) {
  const phone = `+1555${randomInt(1_000_000, 9_999_999)}`;
  await identity.requestCode(phone);
  const session = await identity.verifyCode(phone, codes.get(phone));
  const grant = await db.roleGrant.create({ data: { userId: session.userId, role,
    ...(domain ? { staffDomains: { create: [{ domain }] } } : {}) } });
  assert.ok(await contexts.select(session.sessionToken, grant.id));
  return session;
}
try {
  const customer = await actor("customer");
  const other = await actor("customer");
  const artist = await actor("artist");
  const product = await db.artistProduct.create({ data: { artistUserId: artist.userId,
    title: "اثر آزمایشی کانتینر", priceToman: 14000n, publicationStatus: "published", stockQuantity: 6 } });
  const put = await fetch(api + "/customer/cart/items/" + product.id, { method: "PUT",
    headers: { authorization: `Bearer ${customer.sessionToken}`, "content-type": "application/json" },
    body: JSON.stringify({ version: 0, quantity: 2 }) });
  assert.equal(put.status, 200);
  const viaWeb = (session, init = {}) => fetch(web + "/api/customer/cart", {
    ...init, headers: { cookie: `negarin_session=${session.sessionToken}`, ...init.headers }
  });
  const stored = await viaWeb(customer);
  assert.equal(stored.status, 200);
  const cart = await stored.json();
  assert.equal(cart.items[0].productId, product.id);
  assert.deepEqual((await (await viaWeb(other)).json()).items, []);
  assert.equal((await viaWeb(artist)).status, 403);
  const wrongOrigin = await viaWeb(customer, { method: "DELETE", headers: {
    origin: "http://api:4000", "content-type": "application/json" }, body: JSON.stringify({ version: cart.version }) });
  assert.equal(wrongOrigin.status, 403);
  assert.equal((await (await viaWeb(customer)).json()).version, cart.version);
  const cleared = await viaWeb(customer, { method: "DELETE", headers: {
    origin: web, "content-type": "application/json" }, body: JSON.stringify({ version: cart.version }) });
  assert.equal(cleared.status, 200);
  const readBack = await (await viaWeb(customer)).json();
  assert.equal(readBack.version, cart.version + 1);
  assert.deepEqual(readBack.items, []);
  const reviewer = await actor("staff", "products");
  const financeStaff = await actor("staff", "finance");
  const artistCommand = (path, body) => fetch(api + "/artist/products" + path, { method: "POST",
    headers: { authorization: `Bearer ${artist.sessionToken}`, "content-type": "application/json" }, body: JSON.stringify(body) });
  const draft = await artistCommand("", { title: "اثر در انتظار بررسی آزمایشی", description: "شرح آزمون", priceToman: "1200" });
  assert.equal(draft.status, 201);
  const review = await draft.json();
  assert.equal((await artistCommand("/" + review.id + "/submit", { version: review.version })).status, 201);
  const reviewURL = web + "/api/admin/product-reviews/" + review.id;
  const adminAction = (session, origin) => fetch(reviewURL + "/request-changes", { method: "POST",
    headers: { origin, "content-type": "application/json", cookie: `negarin_session=${session.sessionToken}` },
    body: JSON.stringify({ version: review.version + 1, reason: "شرح آزمایشی را تکمیل کنید" }) });
  assert.equal((await adminAction(reviewer, "http://api:4000")).status, 403);
  assert.equal((await adminAction(financeStaff, web)).status, 403);
  assert.equal((await adminAction(reviewer, web)).status, 201);
  const afterReview = await fetch(reviewURL, { headers: { cookie: `negarin_session=${reviewer.sessionToken}` } });
  assert.equal((await afterReview.json()).publicationStatus, "changes_requested");
  console.log("PASS: real isolated cart mutation and scoped admin review read-back; anonymous, foreign data, wrong origins and scopes denied");
} finally {
  await db.$disconnect();
}
