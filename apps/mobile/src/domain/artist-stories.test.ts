import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../api/client", () => ({ apiJson: vi.fn(), getApiBaseUrl: vi.fn() }));
vi.mock("expo-secure-store", () => ({ getItemAsync: vi.fn(), setItemAsync: vi.fn(), deleteItemAsync: vi.fn() }));
import { apiJson, getApiBaseUrl } from "../api/client";
import * as SecureStore from "expo-secure-store";
import { changeOwnStoryProduct, readEligibleStoryProducts, parseEligibleProductPage, changeOwnStory, changeOwnStoryImage, changeOwnStoryVideo, maxStoryVideoBytes, readOwnStoryVideo, storyVideoUploadCommand, validStoryVideoAsset, createOwnStory, maxStoryImageBytes, normalizeStoryText, parseOwnStories, readStoryWorkspace, storyImageUploadCommand, type OwnStory } from "./artist-stories";
const artistId = "00000000-0000-4000-8000-000000000001";
const storyId = "00000000-0000-4000-8000-000000000002";
const otherId = "00000000-0000-4000-8000-000000000003";
const imageId = "00000000-0000-4000-8000-000000000004";
const time = "2026-10-04T10:00:00.000Z";
const text = { title: "روایت", body: "متن\nروایت" };
const initial: OwnStory = { id: storyId, artistId, version: 1, published: false, publishedAt: null, createdAt: time, imageId: null, videoId: null, relatedProductId: null, ...text };
const live: OwnStory = { ...initial, version: 2, published: true, publishedAt: time };
const edited: OwnStory = { ...live, version: 3, published: false, publishedAt: null, title: "عنوان جدید" };
const profile = { artistId, version: 0, published: false, displayName: "", biography: "", craft: "", city: "" };
const root = "/api/v1/artist/stories";
const storage = new Map<string, string>();
const writes = () => vi.mocked(apiJson).mock.calls.filter(([, , options]) => options?.method === "PUT" || options?.method === "POST");
function identity(id = artistId, role = "artist") { vi.mocked(apiJson).mockResolvedValueOnce({ userId: id, activeRole: role }); }
function creation() { identity(); vi.mocked(apiJson).mockResolvedValueOnce([]).mockResolvedValueOnce({ id: storyId }); }
function workspace(items: OwnStory[] = []) { identity(); vi.mocked(apiJson).mockResolvedValueOnce(profile).mockResolvedValueOnce(items); }
function scopedResponses(...responses: unknown[]) {
  vi.mocked(apiJson).mockImplementation(async (path) => {
    if (path === "/api/v1/identity/context") return { userId: artistId, activeRole: "artist" };
    const next = responses.shift();
    if (next instanceof Error) throw next;
    return next;
  });
}
beforeEach(() => {
  storage.clear(); vi.resetAllMocks(); vi.mocked(getApiBaseUrl).mockReturnValue("https://api.example.test");
  vi.mocked(SecureStore.getItemAsync).mockImplementation(async key => storage.get(key) ?? null);
  vi.mocked(SecureStore.setItemAsync).mockImplementation(async (key, value) => { storage.set(key, value); });
  vi.mocked(SecureStore.deleteItemAsync).mockImplementation(async key => { storage.delete(key); });
});
describe("native artist story authoring", () => {
  it("enforces owner, revision, dates, distinct IDs, media identifiers and text", () => {
    expect(parseOwnStories([initial, { ...live, id: otherId }], artistId)).toHaveLength(2);
    for (const bad of [[initial, initial], [{ ...initial, artistId: otherId }], [{ ...initial, published: true }], [{ ...initial, version: 0 }], [{ ...initial, imageId: "bad" }], [{ ...initial, createdAt: "yesterday" }], [{ ...initial, body: "" }]]) expect(parseOwnStories(bad, artistId)).toBeNull();
    expect(normalizeStoryText({ title: " روایت ", body: " متن " })).toEqual({ title: "روایت", body: "متن" });
    for (const bad of [{ title: "a\nb", body: "x" }, { title: "x", body: "x".repeat(10001) }, { title: "\u202eabc", body: "x" }]) expect(() => normalizeStoryText(bad)).toThrow();
  });
  it("persists only the server-generated UUID before version-zero PUT and clears it only after independent readback", async () => {
    creation();
    vi.mocked(apiJson).mockImplementationOnce(async () => { expect([...storage.values()]).toEqual([storyId]); return initial; }).mockResolvedValueOnce([initial]);
    expect(await createOwnStory("token", artistId, text, null)).toEqual(initial);
    expect(writes()).toEqual([[root + "/" + storyId, "token", { method: "PUT", body: JSON.stringify({ version: 0, ...text }) }]]);
    expect(storage.size).toBe(0);
  });
  it("recovers committed story after a lost response without another mutation", async () => {
    creation(); vi.mocked(apiJson).mockRejectedValueOnce(new Error("lost"));
    await expect(createOwnStory("token", artistId, text, null)).rejects.toThrow("lost");
    expect([...storage.values()]).toEqual([storyId]);
    workspace([initial]);
    expect(await readStoryWorkspace("token", artistId)).toMatchObject({ pendingId: null, recoveredId: storyId, stories: [initial] });
    expect(writes()).toHaveLength(1); expect(storage.size).toBe(0);
  });
  it("reuses the same UUID after an unresolved create, including after a new session", async () => {
    creation(); vi.mocked(apiJson).mockRejectedValueOnce(new Error("lost"));
    await expect(createOwnStory("token", artistId, text, null)).rejects.toThrow();
    workspace(); expect(await readStoryWorkspace("new-token", artistId)).toMatchObject({ pendingId: storyId });
    identity(); vi.mocked(apiJson).mockResolvedValueOnce([]).mockResolvedValueOnce(initial).mockResolvedValueOnce([initial]);
    expect(await createOwnStory("new-token", artistId, text, storyId)).toEqual(initial);
    expect(writes().map(([path]) => path)).toEqual([root + "/" + storyId, root + "/" + storyId]);
    expect(vi.mocked(apiJson).mock.calls.filter(([p]) => p.endsWith("/new-id"))).toHaveLength(1);
  });
  it("isolates pending creation by actual artist and API origin and rejects role changes", async () => {
    creation(); vi.mocked(apiJson).mockRejectedValueOnce(new Error("lost"));
    await expect(createOwnStory("token", artistId, text, null)).rejects.toThrow();
    identity(otherId); await expect(readStoryWorkspace("token", artistId)).rejects.toThrow();
    identity(artistId, "customer"); await expect(readStoryWorkspace("token", artistId)).rejects.toThrow();
    vi.mocked(getApiBaseUrl).mockReturnValue("https://another.example.test");
    workspace(); expect(await readStoryWorkspace("token", artistId)).toMatchObject({ pendingId: null });
    expect([...storage.values()]).toEqual([storyId]);
  });
  it("fails closed when durable ID cannot be stored or read back", async () => {
    creation(); vi.mocked(SecureStore.setItemAsync).mockResolvedValueOnce(undefined);
    await expect(createOwnStory("token", artistId, text, null)).rejects.toThrow();
    expect(writes()).toHaveLength(0);
  });
  it("rejects a malformed create acknowledgement and retains recovery identity", async () => {
    creation(); vi.mocked(apiJson).mockResolvedValueOnce({ ...initial, imageId });
    await expect(createOwnStory("token", artistId, text, null)).rejects.toThrow();
    expect([...storage.values()]).toEqual([storyId]); expect(writes()).toHaveLength(1);
  });
  it("edits text as draft without changing existing media or product identities", async () => {
    const before = { ...live, imageId, relatedProductId: otherId };
    const after = { ...edited, imageId, relatedProductId: otherId };
    expect(parseOwnStories([before], artistId)?.[0]).toEqual(before);
    scopedResponses([before], after, [after]);
    expect(await changeOwnStory("token", before, { kind: "save", text: after })).toEqual(after);
    expect(writes()).toEqual([[root + "/" + storyId, "token", { method: "PUT", body: JSON.stringify({ version: 2, title: edited.title, body: edited.body }) }]]);
  });
  it("accepts identical snapshots in different property orders", async () => {
    const reordered = Object.fromEntries(Object.entries(initial).reverse()) as OwnStory;
    expect(JSON.stringify(reordered)).not.toBe(JSON.stringify(initial));
    expect(parseOwnStories([initial], artistId)?.[0]).toEqual(initial);
    scopedResponses([initial], live, [live]);
    expect(await changeOwnStory("token", reordered, { kind: "publication", published: true })).toEqual(live);
    expect(writes()).toHaveLength(1);
  });
  it("still rejects changes to any snapshot field at the same revision", async () => {
    const changed = [
      { ...initial, id: otherId }, { ...initial, artistId: otherId },
      { ...initial, title: "عنوان دیگر" }, { ...initial, body: "متن دیگر" },
      { ...initial, published: true, publishedAt: time },
      { ...initial, createdAt: "2026-10-04T09:00:00.000Z" },
      { ...initial, imageId }, { ...initial, videoId: imageId }, { ...initial, relatedProductId: otherId }
    ];
    for (const current of changed) {
      identity(); vi.mocked(apiJson).mockResolvedValueOnce([current]);
      await expect(changeOwnStory("token", initial, { kind: "publication", published: true })).rejects.toThrow();
    }
    expect(writes()).toHaveLength(0);
    const changedPublicationDate = { ...live, publishedAt: "2026-10-04T11:00:00.000Z" };
    identity(); vi.mocked(apiJson).mockResolvedValueOnce([changedPublicationDate]);
    await expect(changeOwnStory("token", live, { kind: "publication", published: false })).rejects.toThrow();
    expect(writes()).toHaveLength(0);
  });
  it("publishes only with an explicit version-bound command", async () => {
    identity(); vi.mocked(apiJson).mockResolvedValueOnce([initial]).mockResolvedValueOnce(live).mockResolvedValueOnce([live]);
    expect(await changeOwnStory("token", initial, { kind: "publication", published: true })).toEqual(live);
    expect(writes()).toEqual([[root + "/" + storyId + "/publication", "token", { method: "POST", body: JSON.stringify({ version: 1, published: true }) }]]);
  });
  it("rejects stale pre-read and contradictory media or readback; never auto-replays", async () => {
    scopedResponses([live], [initial], { ...live, imageId }, [initial], live, [{ ...live, version: 3 }]);
    await expect(changeOwnStory("token", initial, { kind: "publication", published: true })).rejects.toThrow();
    expect(writes()).toHaveLength(0);
    await expect(changeOwnStory("token", initial, { kind: "publication", published: true })).rejects.toThrow();
    await expect(changeOwnStory("token", initial, { kind: "publication", published: true })).rejects.toThrow();
    expect(writes()).toHaveLength(2);
  });
  it("validates image picker output and server base64 limits before upload", () => {
    expect(storyImageUploadCommand(initial, { type: "image", base64: "aGVsbG8=" })).toEqual({ version: 1, base64: "aGVsbG8=" });
    for (const asset of [{ type: "video", base64: "aGVsbG8=" }, { type: "image", base64: "" },
      { type: "image", base64: "A===" }, { type: "image", base64: "abc" },
      { type: "image", base64: "A".repeat(Math.ceil(maxStoryImageBytes / 3) * 4 + 4) }]) {
      expect(storyImageUploadCommand(initial, asset)).toBeNull();
    }
    expect(storyImageUploadCommand({ ...initial, version: 2147483647 }, { type: "image", base64: "aGVsbG8=" })).toBeNull();
  });
  it("uploads a story image with the exact revision and independently confirms unpublishing", async () => {
    const uploaded = { ...live, version: 3, published: false, publishedAt: null, imageId };
    scopedResponses([live], uploaded, [uploaded]);
    expect(await changeOwnStoryImage("token", live, { kind: "upload", base64: "aGVsbG8=" })).toEqual(uploaded);
    expect(vi.mocked(apiJson).mock.calls.filter(([path, , options]) => path === root + "/" + storyId + "/image" && options?.method === "POST"))
      .toEqual([[root + "/" + storyId + "/image", "token", { method: "POST", body: JSON.stringify({ version: 2, base64: "aGVsbG8=" }) }]]);
  });
  it("removes the active story image without deleting historical media or changing other fields", async () => {
    const before = { ...initial, imageId };
    const after = { ...before, imageId: null, version: 2 };
    scopedResponses([before], after, [after]);
    expect(await changeOwnStoryImage("token", before, { kind: "remove" })).toEqual(after);
    expect(vi.mocked(apiJson).mock.calls.filter(([path, , options]) => path === root + "/" + storyId + "/image" && options?.method === "DELETE"))
      .toEqual([[root + "/" + storyId + "/image", "token", { method: "DELETE", body: JSON.stringify({ version: 1 }) }]]);
  });
  it("blocks stale image commands and never replays an ambiguous upload", async () => {
    scopedResponses([{ ...initial, title: "تغییر همزمان" }]);
    await expect(changeOwnStoryImage("token", initial, { kind: "upload", base64: "aGVsbG8=" })).rejects.toThrow();
    expect(vi.mocked(apiJson).mock.calls.filter(([, , options]) => options?.method === "POST")).toHaveLength(0);
    scopedResponses([initial], new Error("network lost"));
    await expect(changeOwnStoryImage("token", initial, { kind: "upload", base64: "aGVsbG8=" })).rejects.toThrow("network lost");
    expect(vi.mocked(apiJson).mock.calls.filter(([path, , options]) => path === root + "/" + storyId + "/image" && options?.method === "POST")).toHaveLength(1);
  });
  it("rejects contradictory image acknowledgements and readbacks", async () => {
    scopedResponses([initial], { ...initial, version: 2, imageId: null });
    await expect(changeOwnStoryImage("token", initial, { kind: "upload", base64: "aGVsbG8=" })).rejects.toThrow();
    const uploaded = { ...initial, version: 2, imageId };
    scopedResponses([initial], uploaded, [{ ...uploaded, imageId: otherId }]);
    await expect(changeOwnStoryImage("token", initial, { kind: "upload", base64: "aGVsbG8=" })).rejects.toThrow();
    expect(vi.mocked(apiJson).mock.calls.filter(([path, , options]) => path === root + "/" + storyId + "/image" && options?.method === "POST")).toHaveLength(2);
  });
  it("requires an existing image to remove and refuses media mutation after abort", async () => {
    await expect(changeOwnStoryImage("token", initial, { kind: "remove" })).rejects.toThrow();
    const controller = new AbortController(); controller.abort();
    await expect(changeOwnStoryImage("token", initial, { kind: "upload", base64: "aGVsbG8=" }, controller.signal)).rejects.toThrow();
    expect(apiJson).not.toHaveBeenCalled();
  });
  it("validates local video selection and exact bounded byte length", () => {
    const asset = {type: "video", uri: "file:///data/cache/video.mp4", fileSize: 5, duration: 60000};
    expect(validStoryVideoAsset(asset)).toBe(true);
    for (const bad of [{...asset, type: "image"}, {...asset, uri: "https://example.test/a.mp4"},
      {...asset, uri: "file:///data/a.mp4?x"}, {...asset, fileSize: 0}, {...asset, fileSize: maxStoryVideoBytes + 1}, {...asset, duration: 60001}]) expect(validStoryVideoAsset(bad)).toBe(false);
    expect(storyVideoUploadCommand(initial, "aGVsbG8=", 5)).toEqual({version: 1, base64: "aGVsbG8="});
    for (const size of [0, 4, 6, maxStoryVideoBytes + 1]) expect(storyVideoUploadCommand(initial, "aGVsbG8=", size)).toBeNull();
    expect(storyVideoUploadCommand(initial, "A===", 1)).toBeNull();
  });
  it("uploads a video and confirms the unpublished story without changing image or product", async () => {
    const before = {...live, imageId, relatedProductId: otherId};
    const after = {...before, version: 3, published: false, publishedAt: null, videoId: otherId};
    scopedResponses([before], after, [after]);
    expect(await changeOwnStoryVideo("token", before, {kind: "upload", base64: "aGVsbG8=", byteLength: 5})).toEqual(after);
    expect(vi.mocked(apiJson).mock.calls.filter(([, , options]) => options?.method === "POST"))
      .toEqual([[root + "/" + storyId + "/video", "token", {method: "POST", body: JSON.stringify({version: 2, base64: "aGVsbG8="})}]]);
  });
  it("detaches a video with the exact revision and verifies independent readback", async () => {
    const before = {...initial, videoId: otherId};
    const after = {...before, version: 2, videoId: null};
    scopedResponses([before], after, [after]);
    expect(await changeOwnStoryVideo("token", before, {kind: "remove"})).toEqual(after);
    expect(vi.mocked(apiJson).mock.calls.filter(([, , options]) => options?.method === "DELETE"))
      .toEqual([[root + "/" + storyId + "/video", "token", {method: "DELETE", body: JSON.stringify({version: 1})}]]);
  });
  it("rejects stale story and invalid acknowledgement or contradictory readback", async () => {
    const intent = {kind: "upload" as const, base64: "aGVsbG8=", byteLength: 5};
    const after = {...initial, version: 2, videoId: otherId};
    scopedResponses([live], [initial], {...after, imageId}, [initial], after, [{...after, version: 3}]);
    await expect(changeOwnStoryVideo("token", initial, intent)).rejects.toThrow();
    expect(writes()).toHaveLength(0);
    await expect(changeOwnStoryVideo("token", initial, intent)).rejects.toThrow();
    await expect(changeOwnStoryVideo("token", initial, intent)).rejects.toThrow();
    expect(writes()).toHaveLength(2);
  });
  it("does not replay a video upload after ambiguous failure", async () => {
    scopedResponses([initial], new Error("lost"));
    await expect(changeOwnStoryVideo("token", initial, {kind: "upload", base64: "aGVsbG8=", byteLength: 5})).rejects.toThrow("lost");
    expect(writes()).toHaveLength(1);
  });
  it("reads private video only through the verified owner route", async () => {
    const before = {...initial, videoId: otherId};
    const media = {id: otherId, width: 1280, height: 720, durationMs: 2000, byteLength: 100, contentType: "video/mp4", url: "https://storage.example.test/video?signature=test", expiresInSeconds: 300};
    scopedResponses([before], media);
    const started = Date.now();
    const lease = await readOwnStoryVideo("token", before);
    expect(lease.media).toEqual(media);
    expect(lease.expiresAt).toBeGreaterThanOrEqual(started + 300000);
    expect(vi.mocked(apiJson)).toHaveBeenLastCalledWith(root + "/" + storyId + "/videos/" + otherId, "token", {signal: undefined});
    expect(writes()).toHaveLength(0);
  });
  it("rejects foreign role, stale snapshot, foreign media and aborted preview", async () => {
    const before = {...initial, videoId: otherId};
    identity(artistId, "customer");
    await expect(readOwnStoryVideo("token", before)).rejects.toThrow();
    scopedResponses([initial]);
    await expect(readOwnStoryVideo("token", before)).rejects.toThrow();
    scopedResponses([before], {id: imageId, width: 10, height: 10, durationMs: 1, byteLength: 10, contentType: "video/mp4", url: "https://storage.example.test/video", expiresInSeconds: 300});
    await expect(readOwnStoryVideo("token", before)).rejects.toThrow();
    const controller = new AbortController(); controller.abort();
    await expect(readOwnStoryVideo("token", before, false, controller.signal)).rejects.toThrow();
    expect(writes()).toHaveLength(0);
  });
  it("validates eligible product pages and exact integer prices", () => {
    const product = {id: otherId, title: "اثر", priceToman: "9223372036854775807", availability: "out_of_stock"};
    const page = {page: 1, pageSize: 10, hasMore: false, items: [product]};
    expect(parseEligibleProductPage(page, 1)).toEqual(page);
    for (const bad of [{...page, page: 2}, {...page, pageSize: 20}, {...page, hasMore: true},
      {...page, items: [product, product]}, {...page, items: [{...product, priceToman: "9223372036854775808"}]},
      {...page, items: [{...product, availability: "unknown"}]}, {...page, items: [{...product, priceToman: 10}]}]) {
      expect(parseEligibleProductPage(bad, 1)).toBeNull();
    }
    expect(parseEligibleProductPage(page, 1001)).toBeNull();
  });
  it("reads only the authenticated eligible products endpoint", async () => {
    const page = {page: 2, pageSize: 10, hasMore: false, items: []};
    scopedResponses(page);
    expect(await readEligibleStoryProducts("token", artistId, 2)).toEqual(page);
    expect(vi.mocked(apiJson)).toHaveBeenLastCalledWith(root + "/eligible-products?page=2&pageSize=10", "token", {signal: undefined});
  });
  it("links a freshly revalidated eligible product and preserves media while unpublishing", async () => {
    const product = {id: otherId, title: "اثر", priceToman: "10000", availability: "out_of_stock" as const};
    const before = {...live, imageId, videoId: storyId};
    const after = {...before, version: 3, published: false, publishedAt: null, relatedProductId: otherId};
    scopedResponses([before], {page: 1, pageSize: 10, hasMore: false, items: [product]}, after, [after]);
    expect(await changeOwnStoryProduct("token", before, {page: 1, product})).toEqual(after);
    expect(writes()).toEqual([[root + "/" + storyId + "/product", "token", {method: "PUT", body: JSON.stringify({version: 2, productId: otherId})}]]);
  });
  it("detaches even an ineligible existing product without requiring an eligible list", async () => {
    const before = {...initial, relatedProductId: otherId};
    const after = {...before, version: 2, relatedProductId: null};
    scopedResponses([before], after, [after]);
    expect(await changeOwnStoryProduct("token", before, null)).toEqual(after);
    expect(writes()).toEqual([[root + "/" + storyId + "/product", "token", {method: "PUT", body: JSON.stringify({version: 1, productId: null})}]]);
    expect(vi.mocked(apiJson).mock.calls.some(([path]) => path.includes("eligible-products"))).toBe(false);
  });
  it("blocks stale story, removed eligibility and changed product metadata before writing", async () => {
    const product = {id: otherId, title: "اثر", priceToman: "10000", availability: "in_stock" as const};
    const choice = {page: 1, product};
    const page = {page: 1, pageSize: 10, hasMore: false, items: []};
    scopedResponses([live], [initial], page, [initial], {...page, items: [{...product, priceToman: "20000"}]});
    for (let i = 0; i < 3; i++) await expect(changeOwnStoryProduct("token", initial, choice)).rejects.toThrow();
    expect(writes()).toHaveLength(0);
  });
  it("rejects contradictory link acknowledgements and uncertain writes without replay", async () => {
    const before = {...initial, relatedProductId: otherId};
    const after = {...before, version: 2, relatedProductId: null};
    scopedResponses([before], {...after, imageId}, [before], after, [{...after, version: 3}], [before], new Error("lost"));
    for (let i = 0; i < 3; i++) await expect(changeOwnStoryProduct("token", before, null)).rejects.toThrow();
    expect(writes()).toHaveLength(3);
  });
  it("rejects unchanged links and aborted or foreign-role commands", async () => {
    await expect(changeOwnStoryProduct("token", initial, null)).rejects.toThrow();
    const before = {...initial, relatedProductId: otherId};
    const controller = new AbortController(); controller.abort();
    await expect(changeOwnStoryProduct("token", before, null, controller.signal)).rejects.toThrow();
    identity(artistId, "customer");
    await expect(changeOwnStoryProduct("token", before, null)).rejects.toThrow();
    expect(writes()).toHaveLength(0);
  });
  it("does not dispatch on abort", async () => {
    const controller = new AbortController();
    identity(); vi.mocked(apiJson).mockImplementationOnce(async () => { controller.abort(); return [initial]; });
    await expect(changeOwnStory("token", initial, { kind: "publication", published: true }, controller.signal)).rejects.toThrow();
    expect(writes()).toHaveLength(0);
  });
  it("serializes concurrent account mutations before dispatch", async () => {
    let release!: (value: unknown) => void;
    let entered!: () => void;
    let reads = 0;
    const waiting = new Promise<void>(resolve => { entered = resolve; });
    vi.mocked(apiJson).mockImplementation(async (path) => {
      if (path === "/api/v1/identity/context") return { userId: artistId, activeRole: "artist" };
      if (path === root && reads++ === 0) { entered(); return new Promise(resolve => { release = resolve; }); }
      if (path === root + "/" + storyId + "/publication") return live;
      if (path === root) return [live];
      throw new Error("unexpected request " + path);
    });
    const first = changeOwnStory("token", initial, { kind: "publication", published: true });
    await waiting;
    await expect(changeOwnStory("token", initial, { kind: "publication", published: true })).rejects.toThrow();
    release([initial]);
    expect(await first).toEqual(live);
    expect(writes()).toHaveLength(1);
  });
});
