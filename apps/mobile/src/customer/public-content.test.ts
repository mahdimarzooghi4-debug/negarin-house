import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../api/client", () => ({ apiJson: vi.fn() }));
import { apiJson } from "../api/client";
import { parsePublicArtist, parsePublicStory, parseStoryPage, readStories, readStory, readArtist, readArtistProducts, readStoryImage } from "./public-content";
const artistId = "00000000-0000-4000-8000-000000000001";
const storyId = "00000000-0000-4000-8000-000000000002";
const imageId = "00000000-0000-4000-8000-000000000003";
const productId = "00000000-0000-4000-8000-000000000004";
const profile = { artistId, displayName: "هنرمند", biography: "معرفی هنرمند", craft: "سفال", city: "یزد" };
const publishedAt = "2026-10-04T10:00:00.000Z";
const product = { id: productId, title: "اثر", priceToman: "9007199254740993", availability: "out_of_stock" };
const raw = { id: storyId, title: "روایت", body: "متن روایت", publishedAt, profile, imageId, videoId: null, product };
const image = { id: imageId, width: 100, height: 100, byteLength: 1000, contentType: "image/webp", url: "https://storage.example.test/image?signature=test", expiresInSeconds: 300 };
const page = { page: 1, pageSize: 10, hasMore: false, items: [raw] };
const root = "/api/v1/catalog";
beforeEach(() => vi.mocked(apiJson).mockReset());
describe("native public content", () => {
  it("parses published text, media identifiers and exact linked price without private data", () => {
    expect(parsePublicStory(raw)).toEqual(raw);
    expect(parsePublicStory({ ...raw, product: null, imageId: null })).toMatchObject({ product: null, imageId: null });
    expect(parsePublicArtist({ ...profile, phone: "private" })).toBeNull();
    expect(parsePublicStory({ ...raw, artistUserId: artistId })).toBeNull();
  });
  it("rejects malformed or oversized story data and invalid linked prices", () => {
    for (const bad of [{ ...raw, publishedAt: "yesterday" }, { ...raw, title: "" }, { ...raw, body: "x".repeat(10001) }, { ...raw, imageId: "bad" }, { ...raw, product: { ...product, priceToman: "9223372036854775808" } }]) expect(parsePublicStory(bad)).toBeNull();
  });
  it("checks page identity, bounds and duplicates", () => {
    expect(parseStoryPage(page, 1, 10)).toEqual(page);
    for (const bad of [{ ...page, page: 2 }, { ...page, hasMore: true }, { ...page, items: [raw, raw] }]) expect(parseStoryPage(bad, 1, 10)).toBeNull();
  });
  it("reads public stories without forwarding credentials, including artist-specific pagination", async () => {
    vi.mocked(apiJson).mockResolvedValueOnce(page).mockResolvedValueOnce(page);
    expect(await readStories(1)).toEqual(page);
    expect(await readStories(1, artistId)).toEqual(page);
    expect(apiJson).toHaveBeenNthCalledWith(1, root + "/stories?page=1&pageSize=10", null, { signal: undefined });
    expect(apiJson).toHaveBeenNthCalledWith(2, root + "/artists/" + artistId + "/stories?page=1&pageSize=10", null, { signal: undefined });
    await expect(readStories(0)).rejects.toThrow();
    await expect(readStories(1, "bad")).rejects.toThrow();
    expect(apiJson).toHaveBeenCalledTimes(2);
  });
  it("rejects another artist's story from scoped list", async () => {
    vi.mocked(apiJson).mockResolvedValueOnce(page);
    await expect(readStories(1, productId)).rejects.toThrow();
  });
  it("reads exact story and public artist identity; rejects mismatched replies", async () => {
    vi.mocked(apiJson).mockResolvedValueOnce(raw).mockResolvedValueOnce(profile).mockResolvedValueOnce(raw).mockResolvedValueOnce(profile);
    expect(await readStory(storyId)).toEqual(raw);
    expect(await readArtist(artistId)).toEqual(profile);
    await expect(readStory(productId)).rejects.toThrow();
    await expect(readArtist(productId)).rejects.toThrow();
  });
  it("reads artist products using existing public catalog parser", async () => {
    const empty = { page: 1, pageSize: 10, hasMore: false, items: [] };
    vi.mocked(apiJson).mockResolvedValueOnce(empty);
    expect(await readArtistProducts(artistId, 1)).toEqual(empty);
    expect(apiJson).toHaveBeenCalledWith(root + "/artists/" + artistId + "/products?page=1&pageSize=10", null, { signal: undefined });
  });
  it("validates the signed image read and refuses wrong identity or insecure production URL", async () => {
    const story = parsePublicStory(raw)!;
    vi.mocked(apiJson).mockResolvedValueOnce(image).mockResolvedValueOnce({ ...image, id: productId }).mockResolvedValueOnce({ ...image, url: "http://storage.example.test/image" });
    expect(await readStoryImage(story, false)).toEqual(image);
    expect(apiJson).toHaveBeenNthCalledWith(1, root + "/stories/" + storyId + "/images/" + imageId, null, { signal: undefined });
    await expect(readStoryImage(story, false)).rejects.toThrow();
    await expect(readStoryImage(story, false)).rejects.toThrow();
    await expect(readStoryImage({ ...story, imageId: null }, false)).rejects.toThrow();
    expect(apiJson).toHaveBeenCalledTimes(3);
  });
  it("does not substitute sample content for unavailable public resources", async () => {
    vi.mocked(apiJson).mockRejectedValueOnce(new Error("not found"));
    await expect(readStory(storyId)).rejects.toThrow("not found");
    expect(apiJson).toHaveBeenCalledTimes(1);
  });
});
