import { Buffer } from "node:buffer";
import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { canAccessStaffDomain, canEditArtistProduct, type AuthorizationContext } from "@negarin/authz";
import { enforceDecision } from "./authorization.guard.js";
import { PrismaService } from "./prisma.service.js";
import type { ProductPublicationStatus } from "./generated/prisma/client.js";

import { productContentSnapshot } from "./product-specifications.js";

const reviewSelect = {
  id: true, title: true, description: true, publicationStatus: true,
  imageIds: true, category: true, dimensions: true, materials: true, weight: true, color: true,
  technique: true, careInstructions: true,
  version: true, updatedAt: true
} as const;

const productReviewIdPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type ProductReviewPage={limit:number;after?:{updatedAt:Date;id:string}};

export function parseProductReviewPage(query:unknown):ProductReviewPage{
  if(!query||typeof query!=="object"||Array.isArray(query))throw new BadRequestException();
  const input=query as Record<string,unknown>;
  if(Object.keys(input).some(key=>key!=="limit"&&key!=="cursor"))throw new BadRequestException();
  let limit=50;
  if(input.limit!==undefined){
    if(typeof input.limit!=="string"||!/^(?:[1-9]\d?|100)$/.test(input.limit))throw new BadRequestException();
    limit=Number(input.limit);
  }
  if(input.cursor===undefined)return {limit};
  if(typeof input.cursor!=="string"||input.cursor.length>512||!/^[A-Za-z0-9_-]+$/.test(input.cursor))throw new BadRequestException();
  try{
    const decoded=Buffer.from(input.cursor,"base64url").toString("utf8");
    if(Buffer.from(decoded,"utf8").toString("base64url")!==input.cursor)throw new Error();
    const value=JSON.parse(decoded) as Record<string,unknown>;
    if(!value||typeof value!=="object"||Array.isArray(value)||Object.keys(value).length!==2||
      !Object.hasOwn(value,"updatedAt")||!Object.hasOwn(value,"id")||
      typeof value.updatedAt!=="string"||!productReviewIdPattern.test(String(value.id))||
      Number.isNaN(Date.parse(value.updatedAt))||new Date(value.updatedAt).toISOString()!==value.updatedAt)throw new Error();
    return {limit,after:{updatedAt:new Date(value.updatedAt),id:String(value.id).toLowerCase()}};
  }catch{throw new BadRequestException();}
}

export function encodeProductReviewCursor(product:{id:string;updatedAt:Date}):string{
  return Buffer.from(JSON.stringify({updatedAt:product.updatedAt.toISOString(),id:product.id.toLowerCase()}),"utf8").toString("base64url");
}

export function parsePublicationCommand(body: unknown, needsReason = false): { version: number; reason?: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new BadRequestException();
  const input = body as Record<string, unknown>;
  const keys = needsReason ? ["version", "reason"] : ["version"];
  if (Object.keys(input).some((key) => !keys.includes(key)) ||
    !Number.isSafeInteger(input.version) || (input.version as number) < 0 || (input.version as number) >= 2_147_483_647) {
    throw new BadRequestException();
  }
  if (needsReason && (typeof input.reason !== "string" || !input.reason.trim() || input.reason.length > 2000)) {
    throw new BadRequestException();
  }
  return { version: input.version as number, ...(needsReason ? { reason: (input.reason as string).trim() } : {}) };
}

@Injectable()
export class ProductPublicationService {
  constructor(private readonly database: PrismaService) {}

  async queue(context: AuthorizationContext,page:ProductReviewPage) {
    enforceDecision(canAccessStaffDomain(context, "products"));
    const rows=await this.database.artistProduct.findMany({
      where: {
        publicationStatus:"under_review",archivedAt:null,
        ...(page.after?{OR:[
          {updatedAt:{gt:page.after.updatedAt}},
          {updatedAt:page.after.updatedAt,id:{gt:page.after.id}}
        ]}:{})
      },
      select:reviewSelect,orderBy:[{updatedAt:"asc"},{id:"asc"}],take:page.limit+1
    });
    const hasMore=rows.length>page.limit;
    const items=rows.slice(0,page.limit);
    return {items,nextCursor:hasMore&&items.length?encodeProductReviewCursor(items[items.length-1]!):null};
  }

  async review(context: AuthorizationContext, id: string) {
    enforceDecision(canAccessStaffDomain(context, "products"));
    const product = await this.database.artistProduct.findUnique({ where: { id }, select: reviewSelect });
    if (!product) throw new NotFoundException();
    return product;
  }

  async history(context: AuthorizationContext, id: string, staff = false) {
    if (staff) enforceDecision(canAccessStaffDomain(context, "products"));
    const product = await this.database.artistProduct.findUnique({ where: { id } });
    if (!product) throw new NotFoundException();
    if (!staff) enforceDecision(canEditArtistProduct(context, product));
    return this.database.productPublicationEvent.findMany({
      where: { productId: id }, orderBy: { version: "asc" },
      // Staff identity/request identifiers are not exposed to Artists.
      select: { action: true, fromStatus: true, toStatus: true, version: true, reason: true, content: true, createdAt: true }
    });
  }

  async transition(
    context: AuthorizationContext, id: string,
    action: "submit" | "approve" | "request-changes" | "publish",
    input: { version: number; reason?: string }, requestId: string
  ) {
    const staff = action === "approve" || action === "request-changes";
    if (staff) enforceDecision(canAccessStaffDomain(context, "products"));
    const targets: Record<typeof action, ProductPublicationStatus> = {
      submit: "under_review", approve: "approved", "request-changes": "changes_requested", publish: "published"
    };
    return this.database.$transaction(async (tx) => {
      const product = await tx.artistProduct.findUnique({ where: { id } });
      if (!product) throw new NotFoundException();
      if (!staff) enforceDecision(canEditArtistProduct(context, product));
      const validSource = action === "submit"
        ? ["draft", "changes_requested"].includes(product.publicationStatus)
        : action === "publish" ? product.publicationStatus === "approved" : product.publicationStatus === "under_review";
      if (product.archivedAt || product.version !== input.version || !validSource) {
        throw new ConflictException("product-state-changed");
      }
      const changed = await tx.artistProduct.updateMany({
        where: { id, version: input.version, publicationStatus: product.publicationStatus, archivedAt: null },
        data: { publicationStatus: targets[action], version: { increment: 1 } }
      });
      if (changed.count !== 1) throw new ConflictException("product-state-changed");
      await tx.productPublicationEvent.create({ data: {
        productId: id, actorUserId: context.userId, actorRole: staff ? "staff" : "artist",
        action, fromStatus: product.publicationStatus, toStatus: targets[action], version: input.version + 1,
        reason: input.reason ?? null, content: productContentSnapshot(product), requestId
      } });
      // The review surface deliberately has no price mutation or price approval field.
      return tx.artistProduct.findUniqueOrThrow({ where: { id }, select: reviewSelect });
    });
  }
}
