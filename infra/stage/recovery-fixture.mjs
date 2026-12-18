import assert from "node:assert/strict";
import { createHash, randomBytes, randomInt } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import "reflect-metadata";
import sharp from "sharp";
import { PrismaService } from "./dist/prisma.service.js";
import { hashSessionToken } from "./dist/identity-core.js";

const mode = process.env.NEGARIN_FIXTURE_MODE;
assert.ok(mode === "source" || mode === "restore");
const restore = mode === "restore";
const web = restore ? "http://restore-web:3000" : "http://web:3000";
const endpoint = restore ? "http://restore-minio:9000" : "http://minio:9000";
const bucket = restore ? "negarin-restored" : "negarin-smoke";
const dbURL = restore
  ? "postgresql://restore_ci:synthetic_only@restore-db:5432/negarin_restored?schema=public"
  : "postgresql://negarin_smoke:synthetic_only@database:5432/negarin_smoke?schema=public";
assert.equal(process.env.DATABASE_URL, dbURL);
assert.equal(process.env.WEB_URL, web);
assert.equal(process.env.S3_ENDPOINT, endpoint);
assert.equal(process.env.S3_BUCKET, bucket);
const sdk = createRequire("/app/packages/storage/package.json")("@aws-sdk/client-s3");
const storage = new sdk.S3Client({ endpoint, region: "us-east-1", forcePathStyle: true, credentials: {
  accessKeyId: process.env.S3_ACCESS_KEY_ID, secretAccessKey: process.env.S3_SECRET_ACCESS_KEY } });
const db = new PrismaService();
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
async function wait(url) {
  for (let i=0;i<30;i++) {
    try { if ((await fetch(url, { signal: AbortSignal.timeout(1500) })).ok) return; } catch { /* waiting on local service */ }
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  throw Error("isolated endpoint did not become ready");
}
const call = (path, token, body) => fetch(web + path, { redirect:"error", method:body ? "POST" : "GET",
  headers: { ...(token ? { cookie:"negarin_session="+token } : {}), ...(body ? { origin:web, "content-type":"application/json" } : {}) },
  ...(body ? {body:JSON.stringify(body)} : {})
});
async function signed(path, token) {
  const grant = await call(path, token);
  assert.equal(grant.status, 200);
  assert.equal(grant.headers.get("cache-control"), "no-store");
  const dto = await grant.json();
  assert.equal(dto.contentType, "image/webp");
  const url = new URL(dto.url);
  assert.equal(url.origin, endpoint);
  assert.ok(url.pathname.startsWith("/"+bucket+"/"));
  return url;
}
try {
  await wait((restore ? "http://restore-api:4000" : "http://api:4000") + "/api/v1/ready");
  await wait(web + "/customer/cart");
  await wait(endpoint + "/minio/health/ready");
  if (!restore) {
    async function artist() {
      const account = await db.identityUser.create({data:{phone:"+1555"+randomInt(1_000_000,9_999_999)}});
      const grant = await db.roleGrant.create({data:{userId: account.id,role:"artist"}});
      const token = randomBytes(32).toString("base64url");
      await db.authSession.create({data:{userId:account.id,tokenHash:hashSessionToken(token),
        activeGrantId:grant.id,expiresAt:new Date(Date.now()+3600_000)}});
      return {id:account.id, token};
    }
    const owner=await artist(), stranger=await artist();
    const product=await db.artistProduct.create({data:{artistUserId:owner.id,title:"تصویر آزمایشی بازیابی",priceToman:1900n}});
    const base64=(await sharp({create:{width:14,height:10,channels:3,background:"blue"}}).png().toBuffer()).toString("base64");
    const gallery="/api/artist/products/"+product.id+"/images";
    const upload=await call(gallery,owner.token,{version:product.version,base64});
    assert.equal(upload.status,201);
    const image=await upload.json();
    const url=await signed(gallery+"/"+image.id,owner.token);
    const response=await fetch(url,{redirect:"error"});
    assert.equal(response.status,200);
    const bytes=Buffer.from(await response.arrayBuffer());
    const key=decodeURIComponent(url.pathname.slice(bucket.length+2));
    process.stdout.write(JSON.stringify({product:product.id,image:image.id,key,hash:digest(bytes),
      bytes:bytes.toString("base64"),owner:owner.token,stranger:stranger.token}));
  } else {
    const snapshot=JSON.parse(await readFile("/tmp/negarin-restore.json","utf8"));
    const bytes=Buffer.from(snapshot.bytes,"base64");
    assert.ok(bytes.length>0&&bytes.length<=2048);
    assert.equal(digest(bytes),snapshot.hash);
    const image=await db.productImage.findUniqueOrThrow({where:{id:snapshot.image}});
    assert.equal(image.productId,snapshot.product);
    assert.equal(image.objectKey,snapshot.key);
    await storage.send(new sdk.CreateBucketCommand({Bucket:bucket}));
    await storage.send(new sdk.PutObjectCommand({Bucket:bucket,Key:image.objectKey,Body:bytes,
      ContentType:"image/webp",ContentLength:bytes.length,IfNoneMatch:"*"}));
    const path="/api/artist/products/"+image.productId+"/images/"+image.id;
    assert.equal((await call(path,null)).status,401);
    assert.equal((await call(path,snapshot.stranger)).status,404);
    const url=await signed(path,snapshot.owner);
    const bare=new URL(url); bare.search="";
    assert.equal((await fetch(bare,{redirect:"error"})).status,403);
    const response=await fetch(url,{redirect:"error"});
    assert.equal(response.status,200);
    const restored=Buffer.from(await response.arrayBuffer());
    assert.equal(digest(restored),snapshot.hash);
    assert.deepEqual(restored,bytes);
    const shape=await sharp(restored).metadata();
    assert.deepEqual([shape.format,shape.width,shape.height],["webp",14,10]);
    console.log("PASS: source containers off; fresh PostgreSQL and private object replay restore exact signed image bytes and deny other audiences");
  }
} finally {
  storage.destroy();
  await db.$disconnect();
}
