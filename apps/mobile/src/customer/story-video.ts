import { apiJson } from "../api/client";
import { isUuid } from "./commerce-types";
import type { PublicStory } from "./public-content";

// Match normalized MP4 output, not the pre-transcode upload limits.
export type StoryVideoRead = { id: string; width: number; height: number; durationMs: number; byteLength: number; contentType: "video/mp4"; url: string; expiresInSeconds: 300 };
export type VideoLease = { media: StoryVideoRead; expiresAt: number };
export function parseStoryVideoRead(value: unknown, expectedId: string, allowInsecureHttp = false): StoryVideoRead | null {
  if (!value || typeof value !== "object" || Array.isArray(value) || !isUuid(expectedId)) return null;
  const v = value as Record<string, unknown>;
  if (v.id !== expectedId || v.contentType !== "video/mp4" || v.expiresInSeconds !== 300 ||
      !Number.isSafeInteger(v.width) || Number(v.width) < 1 || Number(v.width) > 1280 ||
      !Number.isSafeInteger(v.height) || Number(v.height) < 1 || Number(v.height) > 1280 ||
      !Number.isSafeInteger(v.durationMs) || Number(v.durationMs) < 1 || Number(v.durationMs) > 60100 ||
      !Number.isSafeInteger(v.byteLength) || Number(v.byteLength) < 1 || Number(v.byteLength) > 10 * 1024 * 1024 ||
      typeof v.url !== "string" || v.url !== v.url.trim() || /[\u0000-\u0020\u007f]/u.test(v.url)) return null;
  try {
    const url = new URL(v.url);
    if (!url.hostname || url.username || url.password || url.hash ||
        (url.protocol !== "https:" && !(allowInsecureHttp && url.protocol === "http:"))) return null;
    return { id: expectedId, width: Number(v.width), height: Number(v.height), durationMs: Number(v.durationMs),
      byteLength: Number(v.byteLength), contentType: "video/mp4", url: v.url, expiresInSeconds: 300 };
  } catch { return null; }
}
export function leaseRemaining(lease: VideoLease, now = Date.now()): number {
  return Math.max(0, lease.expiresAt - now);
}
export async function readStoryVideo(story: PublicStory, allowInsecureHttp = false, signal?: AbortSignal): Promise<VideoLease> {
  if (!isUuid(story.id) || !isUuid(story.videoId) || signal?.aborted) throw new Error("شناسه ویدیو معتبر نیست.");
  // Conservative local lease begins before requesting the signed URL; network delay does not extend it.
  const started = Date.now();
  const media = parseStoryVideoRead(await apiJson("/api/v1/catalog/stories/" + story.id + "/videos/" + story.videoId, null, { signal }), story.videoId, allowInsecureHttp);
  if (!media || signal?.aborted) throw new Error("ویدیو در دسترس نیست.");
  const lease = { media, expiresAt: started + media.expiresInSeconds * 1000 };
  if (leaseRemaining(lease) <= 0) throw new Error("مهلت دریافت ویدیو پایان یافته است.");
  return lease;
}
