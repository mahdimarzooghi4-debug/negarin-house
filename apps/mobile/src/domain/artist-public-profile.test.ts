import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../api/client", () => ({ apiJson: vi.fn() }));
import { apiJson } from "../api/client";
import { changeOwnProfile, normalizeProfile, parseOwnProfile, readOwnProfile, type ArtistPublicProfile } from "./artist-public-profile";
const artistId = "00000000-0000-4000-8000-000000000001";
const otherId = "00000000-0000-4000-8000-000000000002";
const fields = { displayName: "هنرمند", biography: "معرفی\nهنرمند", craft: "سفال", city: "یزد" };
const published: ArtistPublicProfile = { artistId, version: 3, published: true, ...fields };
const draft: ArtistPublicProfile = { ...published, version: 4, published: false, city: "شیراز" };
const path = "/api/v1/artist/public-profile";
const writes = () => vi.mocked(apiJson).mock.calls.filter(([, , init]) => init?.method === "PUT" || init?.method === "POST");
beforeEach(() => vi.mocked(apiJson).mockReset());
describe("native artist public profile", () => {
  it("accepts the server's empty initial draft but rejects foreign and private profile data", async () => {
    const initial = { artistId, version: 0, published: false, displayName: "", biography: "", craft: "", city: "" };
    expect(parseOwnProfile(initial, artistId)).toEqual(initial);
    expect(parseOwnProfile({ ...initial, published: true }, artistId)).toBeNull();
    expect(parseOwnProfile({ ...published, phone: "private" }, artistId)).toBeNull();
    expect(parseOwnProfile(published, otherId)).toBeNull();
    vi.mocked(apiJson).mockResolvedValueOnce(published);
    expect(await readOwnProfile("token", artistId)).toEqual(published);
    expect(apiJson).toHaveBeenCalledWith(path, "token", { signal: undefined });
  });
  it("normalizes the exact text contract and rejects invalid text", () => {
    expect(normalizeProfile({ ...fields, city: "  یزد  " })).toEqual(fields);
    for (const bad of [{ ...fields, city: "" }, { ...fields, craft: "a\nb" }, { ...fields, displayName: "a\u202eb" }, { ...fields, biography: "x".repeat(2001) }]) expect(() => normalizeProfile(bad)).toThrow();
  });
  it("saves the exact revised fields as draft and verifies independent GET", async () => {
    vi.mocked(apiJson).mockResolvedValueOnce(published).mockResolvedValueOnce(draft).mockResolvedValueOnce(draft);
    expect(await changeOwnProfile("token", published, { kind: "save", fields: { ...fields, city: " شیراز " } })).toEqual(draft);
    expect(apiJson).toHaveBeenNthCalledWith(2, path, "token", { method: "PUT", body: JSON.stringify({ version: 3, ...fields, city: "شیراز" }) });
    expect(apiJson).toHaveBeenNthCalledWith(3, path, "token", { signal: undefined });
  });
  it("publishes and unpublishes only with separate explicit version-bound commands", async () => {
    const live = { ...draft, version: 5, published: true };
    const hidden = { ...live, version: 6, published: false };
    vi.mocked(apiJson).mockResolvedValueOnce(draft).mockResolvedValueOnce(live).mockResolvedValueOnce(live).mockResolvedValueOnce(live).mockResolvedValueOnce(hidden).mockResolvedValueOnce(hidden);
    expect(await changeOwnProfile("token", draft, { kind: "publication", published: true })).toEqual(live);
    expect(await changeOwnProfile("token", live, { kind: "publication", published: false })).toEqual(hidden);
    expect(apiJson).toHaveBeenNthCalledWith(2, path + "/publication", "token", { method: "POST", body: JSON.stringify({ version: 4, published: true }) });
    expect(apiJson).toHaveBeenNthCalledWith(5, path + "/publication", "token", { method: "POST", body: JSON.stringify({ version: 5, published: false }) });
  });
  it("blocks stale version or same-revision text changes before mutation", async () => {
    for (const current of [{ ...published, version: 4 }, { ...published, city: "قم" }]) {
      vi.mocked(apiJson).mockResolvedValueOnce(current);
      await expect(changeOwnProfile("token", published, { kind: "publication", published: false })).rejects.toThrow();
    }
    expect(writes()).toHaveLength(0);
  });
  it("blocks unchanged, incomplete and exhausted mutations", async () => {
    await expect(changeOwnProfile("token", published, { kind: "save", fields })).rejects.toThrow();
    await expect(changeOwnProfile("token", published, { kind: "publication", published: true })).rejects.toThrow();
    await expect(changeOwnProfile("token", { ...draft, city: "" }, { kind: "publication", published: true })).rejects.toThrow();
    await expect(changeOwnProfile("token", { ...draft, version: 2147483647 }, { kind: "publication", published: true })).rejects.toThrow();
    expect(apiJson).not.toHaveBeenCalled();
  });
  it("rejects foreign, contradictory and nonadvancing acknowledgements", async () => {
    for (const bad of [{ ...draft, artistId: otherId }, { ...draft, published: true }, { ...draft, version: 3 }, { ...draft, city: "قم" }]) {
      vi.mocked(apiJson).mockResolvedValueOnce(published).mockResolvedValueOnce(bad);
      await expect(changeOwnProfile("token", published, { kind: "save", fields: draft })).rejects.toThrow();
    }
    expect(writes()).toHaveLength(4);
  });
  it("does not automatically replay ambiguous writes or accept contradictory readback", async () => {
    vi.mocked(apiJson).mockResolvedValueOnce(published).mockResolvedValueOnce(draft).mockResolvedValueOnce({ ...draft, city: "قم" });
    await expect(changeOwnProfile("token", published, { kind: "save", fields: draft })).rejects.toThrow();
    vi.mocked(apiJson).mockResolvedValueOnce(published).mockRejectedValueOnce(new Error("network lost"));
    await expect(changeOwnProfile("token", published, { kind: "save", fields: draft })).rejects.toThrow("network lost");
    expect(writes()).toHaveLength(2);
  });
  it("serializes commands and stops before dispatch on navigation abort", async () => {
    const controller = new AbortController();
    vi.mocked(apiJson).mockImplementationOnce(async () => { controller.abort(); return published; });
    const first = changeOwnProfile("token", published, { kind: "publication", published: false }, controller.signal);
    await expect(changeOwnProfile("token", published, { kind: "publication", published: false })).rejects.toThrow();
    await expect(first).rejects.toThrow();
    expect(writes()).toHaveLength(0);
  });
});
