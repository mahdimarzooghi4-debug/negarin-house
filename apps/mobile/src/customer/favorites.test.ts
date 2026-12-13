import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../api/client", () => ({ apiJson: vi.fn() }));
import { apiJson } from "../api/client";
import { canChangeFavorite, changeFavorite, parseFavorites, readFavorites } from "./favorites";
const id = "00000000-0000-4000-8000-000000000001";
const other = "00000000-0000-4000-8000-000000000002";
const savedAt = "2026-10-04T10:00:00.000Z";
const product = { id, title: "اثر", category: null, priceToman: "9007199254740993", coverImageId: null, availability: "out_of_stock" };
const item = { productId: id, savedAt, product };
const hidden = { productId: other, savedAt, product: null };
const empty = { version: 3, items: [] };
const saved = { version: 4, items: [item] };
const path = "/api/v1/customer/favorites";
const writes = () => vi.mocked(apiJson).mock.calls.filter(([p]) => p !== path);
beforeEach(() => vi.mocked(apiJson).mockReset());
describe("native favorites", () => {
  it("parses exact decimal prices and hidden entries without inventing metadata", async () => {
    const raw = { version: 4, items: [item, hidden] };
    vi.mocked(apiJson).mockResolvedValueOnce(raw);
    expect(await readFavorites("token")).toEqual(raw);
    expect(apiJson).toHaveBeenCalledWith(path, "token", { signal: undefined });
  });
  it("rejects malformed, duplicate or wrong-product data", () => {
    for (const raw of [{ version: -1, items: [] }, { version: 1, items: [item, item] }, { version: 1, items: [{ ...item, savedAt: "yesterday" }] }, { version: 1, items: [{ ...item, product: { ...product, id: other } }] }, { version: 1, items: [{ ...item, product: { ...product, priceToman: "9223372036854775808" } }] }]) expect(parseFavorites(raw)).toBeNull();
  });
  it("checks eligibility, membership, capacity and exhausted revisions", () => {
    const snapshot = parseFavorites(saved)!;
    expect(canChangeFavorite(snapshot, id, true)).toBe(false);
    expect(canChangeFavorite(snapshot, id, false)).toBe(true);
    expect(canChangeFavorite(snapshot, other, false)).toBe(false);
    expect(canChangeFavorite({ ...snapshot, version: 2147483647 }, other, true)).toBe(false);
    expect(canChangeFavorite({ ...snapshot, items: Array.from({ length: 100 }, (_, i) => ({ productId: "00000000-0000-4000-8000-" + (i + 10).toString().padStart(12, "0"), savedAt, product: null })) }, other, true)).toBe(false);
  });
  it("saves with original revision and independently verifies membership while allowing live metadata updates", async () => {
    const fresh = { ...saved, items: [{ ...item, product: { ...product, priceToman: "120000" } }] };
    vi.mocked(apiJson).mockResolvedValueOnce(empty).mockResolvedValueOnce(saved).mockResolvedValueOnce(fresh);
    expect(await changeFavorite("token", empty, id, true)).toEqual(fresh);
    expect(apiJson).toHaveBeenNthCalledWith(2, path + "/" + id, "token", { method: "PUT", body: JSON.stringify({ version: 3 }) });
    expect(apiJson).toHaveBeenNthCalledWith(3, path, "token", { signal: undefined });
  });
  it("removes a hidden entry without accessing private product detail", async () => {
    const previous = parseFavorites({ version: 4, items: [item, hidden] })!;
    const fresh = { version: 5, items: [item] };
    vi.mocked(apiJson).mockResolvedValueOnce(previous).mockResolvedValueOnce(fresh).mockResolvedValueOnce(fresh);
    expect(await changeFavorite("token", previous, other, false)).toEqual(fresh);
    expect(writes()).toEqual([[path + "/" + other, "token", { method: "DELETE", body: JSON.stringify({ version: 4 }) }]]);
  });
  it("rejects stale pre-read and changed unrelated membership before dispatch", async () => {
    vi.mocked(apiJson).mockResolvedValueOnce({ ...empty, version: 4 });
    await expect(changeFavorite("token", empty, id, true)).rejects.toThrow();
    vi.mocked(apiJson).mockResolvedValueOnce({ ...empty, items: [hidden] });
    await expect(changeFavorite("token", empty, id, true)).rejects.toThrow();
    expect(writes()).toHaveLength(0);
  });
  it("rejects malformed ACK and contradictory readback; never automatically replays", async () => {
    vi.mocked(apiJson).mockResolvedValueOnce(empty).mockResolvedValueOnce({ ...saved, items: [item, hidden] });
    await expect(changeFavorite("token", empty, id, true)).rejects.toThrow();
    vi.mocked(apiJson).mockResolvedValueOnce(empty).mockResolvedValueOnce(saved).mockResolvedValueOnce({ ...saved, items: [] });
    await expect(changeFavorite("token", empty, id, true)).rejects.toThrow();
    vi.mocked(apiJson).mockResolvedValueOnce(empty).mockRejectedValueOnce(new Error("network lost"));
    await expect(changeFavorite("token", empty, id, true)).rejects.toThrow("network lost");
    expect(writes()).toHaveLength(3);
  });
  it("serializes local commands and stops before mutation when navigation aborts", async () => {
    const controller = new AbortController();
    vi.mocked(apiJson).mockImplementationOnce(async () => { controller.abort(); return empty; });
    const first = changeFavorite("token", empty, id, true, controller.signal);
    await expect(changeFavorite("token", empty, other, true)).rejects.toThrow();
    await expect(first).rejects.toThrow();
    expect(writes()).toHaveLength(0);
  });
});
