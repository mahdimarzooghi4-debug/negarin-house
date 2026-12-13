import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../api/client", () => ({ apiJson: vi.fn() }));
import { apiJson } from "../api/client";
import { leaseRemaining, parseStoryVideoRead, readStoryVideo } from "./story-video";
import type { PublicStory } from "./public-content";
const storyId = "00000000-0000-4000-8000-000000000001";
const videoId = "00000000-0000-4000-8000-000000000002";
const artistId = "00000000-0000-4000-8000-000000000003";
const story: PublicStory = { id: storyId, videoId, title: "روایت", body: "متن", publishedAt: "2026-10-04T10:00:00.000Z", profile: { artistId, displayName: "هنرمند", biography: "معرفی", craft: "سفال", city: "یزد" } };
const raw = { id: videoId, width: 1280, height: 720, durationMs: 60100, byteLength: 10 * 1024 * 1024, contentType: "video/mp4", url: "https://storage.example.test/video?signature=test", expiresInSeconds: 300 };
beforeEach(() => { vi.mocked(apiJson).mockReset(); vi.useFakeTimers(); vi.setSystemTime(100000); });
afterEach(() => vi.useRealTimers());
describe("public story video", () => {
  it("accepts normalized output limits and preserves the exact signed URL", () => {
    expect(parseStoryVideoRead(raw, videoId)).toEqual(raw);
  });
  it("rejects foreign IDs, other media, invalid limits and altered expiry", () => {
    for (const bad of [{ ...raw, id: artistId }, { ...raw, contentType: "image/webp" }, { ...raw, width: 1281 }, { ...raw, height: 0 }, { ...raw, durationMs: 60101 }, { ...raw, durationMs: 0 }, { ...raw, byteLength: 10485761 }, { ...raw, expiresInSeconds: 301 }]) expect(parseStoryVideoRead(bad, videoId)).toBeNull();
  });
  it("requires secure URL outside explicit development and refuses userinfo or fragments", () => {
    for (const url of ["http://storage.example.test/video", "file:///data/video.mp4", "https://user:pass@storage.example.test/video", "https://storage.example.test/video#x", " https://storage.example.test/video"]) expect(parseStoryVideoRead({ ...raw, url }, videoId)).toBeNull();
    expect(parseStoryVideoRead({ ...raw, url: "http://localhost/video" }, videoId, true)).not.toBeNull();
  });
  it("reads only exact published story/video route without credentials", async () => {
    vi.mocked(apiJson).mockResolvedValueOnce(raw);
    expect(await readStoryVideo(story)).toEqual({ media: raw, expiresAt: 400000 });
    expect(apiJson).toHaveBeenCalledWith("/api/v1/catalog/stories/" + storyId + "/videos/" + videoId, null, { signal: undefined });
  });
  it("subtracts network delay from the lease and rejects expired response", async () => {
    vi.mocked(apiJson).mockImplementationOnce(async () => { vi.setSystemTime(150000); return raw; });
    const lease = await readStoryVideo(story);
    expect(leaseRemaining(lease)).toBe(250000);
    vi.setSystemTime(400000);
    expect(leaseRemaining(lease)).toBe(0);
    vi.mocked(apiJson).mockImplementationOnce(async () => { vi.setSystemTime(700001); return raw; });
    await expect(readStoryVideo(story)).rejects.toThrow();
  });
  it("refuses absent media, aborted requests and unavailable resources without fallback", async () => {
    await expect(readStoryVideo({ ...story, videoId: null })).rejects.toThrow();
    const controller = new AbortController(); controller.abort();
    await expect(readStoryVideo(story, false, controller.signal)).rejects.toThrow();
    expect(apiJson).not.toHaveBeenCalled();
    vi.mocked(apiJson).mockRejectedValueOnce(new Error("not found"));
    await expect(readStoryVideo(story)).rejects.toThrow("not found");
    expect(apiJson).toHaveBeenCalledTimes(1);
  });
  it("discards a response received after navigation abort", async () => {
    const controller = new AbortController();
    vi.mocked(apiJson).mockImplementationOnce(async () => { controller.abort(); return raw; });
    await expect(readStoryVideo(story, false, controller.signal)).rejects.toThrow();
  });
});
