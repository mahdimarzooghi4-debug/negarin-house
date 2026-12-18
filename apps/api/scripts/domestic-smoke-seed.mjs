import "reflect-metadata";
import { randomInt } from "node:crypto";
import { PrismaService } from "../dist/prisma.service.js";
import { IdentityCore } from "../dist/identity-core.js";
import { ActiveContextResolver } from "../dist/active-context.js";

if (process.env.GITHUB_ACTIONS !== "true" || process.env.NODE_ENV !== "test" ||
    process.env.DATABASE_URL !== "postgresql://negarin:negarin@localhost:5432/negarin_test?schema=public") {
  throw new Error("This fixture must never touch a non-CI database");
}

const db = new PrismaService();
const codes = new Map();
const identity = new IdentityCore(db, { async send(phone, code) { codes.set(phone, code); } },
  "disposable-ci-identity-fixture-not-a-production-secret");
const contexts = new ActiveContextResolver(db);

async function actor(role) {
  const phone = `+1555${randomInt(1_000_000, 9_999_999)}`;
  await identity.requestCode(phone);
  const session = await identity.verifyCode(phone, codes.get(phone));
  const grant = await db.roleGrant.create({ data: { userId: session.userId, role } });
  if (!(await contexts.select(session.sessionToken, grant.id))) throw new Error("fixture grant was not active");
  return session;
}

try {
  const owner = await actor("customer");
  const other = await actor("customer");
  const artist = await actor("artist");
  const p = await db.artistProduct.create({ data: { artistUserId: artist.userId,
    title: "اثر آزمایشی بسته داخلی", priceToman: 14000n, publicationStatus: "published", stockQuantity: 6 } });
  process.stdout.write(JSON.stringify({ owner: owner.sessionToken, other: other.sessionToken, artist: artist.sessionToken, id: p.id }));
} finally {
  await db.$disconnect();
}
