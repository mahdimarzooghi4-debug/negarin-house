import { describe, expect, it } from "vitest";
import { encodeProductReviewCursor, parseProductReviewPage, parsePublicationCommand } from "./product-publication.js";

describe("Publication command boundary", () => {
  it.each([null, [], {}, { version: "1" }, { version: -1 }, { version: 1.5 }, { version: 2147483647 }, { version: 1, priceToman: "1" }])("rejects invalid commands %#", (input) => {
    expect(() => parsePublicationCommand(input)).toThrow();
  });
  it("requires and trims content feedback without accepting unknown fields", () => {
    expect(parsePublicationCommand({ version: 0, reason: " اصلاح شرح " }, true)).toEqual({ version: 0, reason: "اصلاح شرح" });
    expect(() => parsePublicationCommand({ version: 0 }, true)).toThrow();
    expect(() => parsePublicationCommand({ version: 0, reason: " " }, true)).toThrow();
    expect(() => parsePublicationCommand({ version: 0, reason: "x".repeat(2001) }, true)).toThrow();
  });
});

describe("Product review queue cursor boundary",()=>{
  const row={id:"00000000-0000-4000-8000-000000000001",updatedAt:new Date("2026-12-13T10:00:00.000Z")};
  it("uses a bounded default page and round-trips an opaque stable cursor",()=>{
    expect(parseProductReviewPage({})).toEqual({limit:50});
    expect(parseProductReviewPage({limit:"25",cursor:encodeProductReviewCursor(row)})).toEqual({
      limit:25,after:{updatedAt:row.updatedAt,id:row.id}
    });
  });
  it.each([
    null,[],{offset:"1"},{limit:"0"},{limit:"101"},{limit:"01"},{limit:["50"]},
    {cursor:"not-base64!"},{cursor:Buffer.from(JSON.stringify({id:row.id,updatedAt:"not-a-date"})).toString("base64url")},
    {cursor:Buffer.from(JSON.stringify({id:"not-a-uuid",updatedAt:row.updatedAt.toISOString()})).toString("base64url")}
  ])("rejects malformed page query %#",(query)=>{
    expect(()=>parseProductReviewPage(query)).toThrow();
  });
});
