import assert from "node:assert/strict";
import { randomInt, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import "reflect-metadata";
import sharp from "sharp";
import { PrismaService } from "./dist/prisma.service.js";
import { IdentityCore } from "./dist/identity-core.js";
import { ActiveContextResolver } from "./dist/active-context.js";

assert.equal(process.env.NEGARIN_WORKER_MEDIA_SMOKE, "1");
const minio = "http://minio:9000";
const web = "http://web:3000";
assert.equal(process.env.DATABASE_URL, "postgresql://negarin_smoke:synthetic_only@database:5432/negarin_smoke?schema=public");
assert.equal(process.env.REDIS_URL, "redis://redis:6379");
assert.equal(process.env.WEB_URL, web);
assert.equal(process.env.S3_ENDPOINT, minio);
assert.equal(process.env.S3_BUCKET, "negarin-smoke");
assert.equal(process.env.S3_ACCESS_KEY_ID, "negarin_smoke");
assert.equal(process.env.S3_SECRET_ACCESS_KEY, "synthetic_storage_only");

const { S3Client, CreateBucketCommand } = createRequire("/app/packages/storage/package.json")("@aws-sdk/client-s3");
const storage = new S3Client({ endpoint: minio, forcePathStyle: true, region: "us-east-1", credentials: {
  accessKeyId: process.env.S3_ACCESS_KEY_ID, secretAccessKey: process.env.S3_SECRET_ACCESS_KEY
} });
const db = new PrismaService();
const codes = new Map();
const identity = new IdentityCore(db, { async send(phone, code) { codes.set(phone, code); } },
  "worker-media-container-test-only-not-a-credential");
const contexts = new ActiveContextResolver(db);
const api = "http://api:4000/api/v1";

async function waitFor(fn, description) {
  for (let attempt = 0; attempt < 30; attempt++) {
    const result = await fn();
    if (result) return result;
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  throw new Error(description);
}
async function actor(role, domain) {
  const phone = `+1555${randomInt(1_000_000, 9_999_999)}`;
  await identity.requestCode(phone);
  const session = await identity.verifyCode(phone, codes.get(phone));
  const grant = await db.roleGrant.create({ data: { userId: session.userId, role,
    ...(domain ? { staffDomains: { create: [{ domain }] } } : {}) } });
  assert.ok(await contexts.select(session.sessionToken, grant.id));
  return session;
}
const send = (base, path, session, body) => fetch(base + path, {
  redirect: "error", method: body === undefined ? "GET" : "POST", headers: {
    ...(session && (base === web ? { cookie: `negarin_session=${session.sessionToken}` } : { authorization: `Bearer ${session.sessionToken}` })),
    ...(body !== undefined ? { "content-type": "application/json", origin: web } : {})
  }, ...(body !== undefined ? { body: JSON.stringify(body) } : {})
});

try {
  const artist = await actor("artist");
  const foreign = await actor("artist");
  const staff = await actor("staff", "services");
  const unrelated = await actor("staff", "finance");

  const monitoringPath = "/api/admin/service-event-outbox/monitoring";
  assert.equal((await send(web, monitoringPath, unrelated)).status, 403);
  const monitoring = await waitFor(async () => {
    const result = await send(web, monitoringPath, staff);
    assert.equal(result.status, 200);
    const data = await result.json();
    return data.redis === "ok" && data.queue?.workers > 0 ? data : null;
  }, "worker did not register through the real Redis queue");
  assert.equal(monitoring.scope, "internal_processing");
  const command = { idempotencyKey: randomUUID(), artistUserId: artist.userId,
    title: "خدمت آزمایشی داخلی", description: "فقط رویداد داخلی آزمایش شود" };
  const makeRequest = () => send(api, "/admin/service-requests", staff, command);
  const created = await makeRequest();
  assert.equal(created.status, 201);
  const request = await created.json();
  const replay = await makeRequest();
  assert.equal((await replay.json()).id, request.id);
  const sources = await db.serviceRequestEvent.findMany({ where: { requestId: request.id } });
  assert.equal(sources.length, 1);
  assert.equal(sources[0].action, "created");
  const id = sources[0].id;
  const receipt = await waitFor(() => db.serviceEventReceipt.findUnique({ where: { sourceEventId: id } }),
    "controller event never produced a durable worker receipt");
  assert.equal(receipt.consumer, "service_event_v1");
  const outbox = await db.serviceEventOutbox.findUniqueOrThrow({ where: { sourceEventId: id } });
  assert.equal(outbox.state, "processed");
  assert.equal(outbox.processedAt.toISOString(), receipt.processedAt.toISOString());
  assert.equal(await db.serviceEventReceipt.count({ where: { sourceEventId: id } }), 1);
  console.log("PASS: real service command, idempotent replay, registered Redis worker and exact internal PostgreSQL receipt");

  await waitFor(async () => {
    try { return (await fetch(minio + "/minio/health/ready", { signal: AbortSignal.timeout(1000) })).ok; } catch { return false; }
  }, "disposable MinIO never became ready");
  await storage.send(new CreateBucketCommand({ Bucket: "negarin-smoke" }));
  const product = await send(api, "/artist/products", artist, { title: "کالای تصویر آزمایشی", priceToman: "1700" });
  assert.equal(product.status, 201);
  const draft = await product.json();
  const base64 = (await sharp({ create: { width: 12, height: 9, channels: 3, background: "red" } }).png().toBuffer()).toString("base64");
  const gallery = "/api/artist/products/" + draft.id + "/images";
  assert.equal((await send(web, gallery, foreign, { version: draft.version, base64 })).status, 404);
  const upload = await send(web, gallery, artist, { version: draft.version, base64 });
  assert.equal(upload.status, 201);
  const image = await upload.json();
  assert.equal(image.version, draft.version + 1);
  const readPath = gallery + "/" + image.id;
  assert.equal((await send(web, readPath, foreign)).status, 404);
  assert.equal((await send(web, readPath, null)).status, 401);
  const signed = await send(web, readPath, artist);
  assert.equal(signed.status, 200);
  assert.equal(signed.headers.get("cache-control"), "no-store");
  const grant = await signed.json();
  assert.equal(grant.contentType, "image/webp");
  assert.equal(grant.expiresInSeconds, 300);
  const url = new URL(grant.url);
  assert.equal(url.origin, minio);
  assert.ok(url.pathname.startsWith("/negarin-smoke/"));
  const bare = new URL(url);
  bare.search = "";
  assert.equal((await fetch(bare, { redirect: "error" })).status, 403);
  const object = await fetch(url, { redirect: "error" });
  assert.equal(object.status, 200);
  assert.equal(object.headers.get("content-type"), "image/webp");
  const { data, info } = await sharp(Buffer.from(await object.arrayBuffer())).raw().toBuffer({ resolveWithObject: true });
  assert.deepEqual([info.width, info.height, info.channels], [12, 9, 3]);
  assert.ok(data[0] > 220 && data[1] < 35 && data[2] < 35);
  console.log("PASS: real private MinIO product image, exact signed owner WebP pixels, no anonymous/foreign/unsigned reads");
} finally {
  storage.destroy();
  await db.$disconnect();
}
