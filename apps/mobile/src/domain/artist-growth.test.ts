import {beforeEach,describe,expect,it,vi} from "vitest";
vi.mock("../api/client",()=>({apiJson:vi.fn()}));
import {apiJson} from "../api/client";
import {parseGrowthRegistry,readGrowthRegistry} from "./artist-growth";
const artist="00000000-0000-4000-8000-000000000001";
const other="00000000-0000-4000-8000-000000000002";
const canonical={purchasable:false,levels:[{order:1,name:"جوانه"},{order:2,name:"شکوفه"},{order:3,name:"سرو زرین"},{order:4,name:"سفیر جهانی"}]};
function identity(userId=artist,activeRole="artist"){vi.mocked(apiJson).mockResolvedValueOnce({userId,activeRole});}
beforeEach(()=>vi.resetAllMocks());
describe("native Growth registry",()=>{
  it("accepts the exact four ordered server levels",()=>{
    expect(parseGrowthRegistry(canonical)).toEqual(canonical);
  });
  it("rejects renamed, reordered, missing, duplicated and extra levels",()=>{
    for(const levels of [[...canonical.levels].reverse(),canonical.levels.slice(1),[...canonical.levels,canonical.levels[0]],[canonical.levels[0],...canonical.levels.slice(0,3)],canonical.levels.map((v,i)=>i===0?{...v,name:"سطح جدید"}:v),canonical.levels.map((v,i)=>i===0?{...v,order:"1"}:v)])expect(()=>parseGrowthRegistry({...canonical,levels})).toThrow();
  });
  it("rejects purchasable registries and fabricated personal or commercial data",()=>{
    for(const bad of [{...canonical,purchasable:true},{...canonical,purchasable:0},{...canonical,currentLevel:"جوانه"},{...canonical,score:0},{...canonical,history:[]},{...canonical,levels:canonical.levels.map(v=>({...v,threshold:0}))},{...canonical,levels:canonical.levels.map(v=>({...v,price:0}))}])expect(()=>parseGrowthRegistry(bad)).toThrow();
  });
  it("reads only after verifying the Artist identity",async()=>{
    identity();vi.mocked(apiJson).mockResolvedValueOnce(canonical);
    expect(await readGrowthRegistry("token",artist)).toEqual(canonical);
    expect(vi.mocked(apiJson).mock.calls).toEqual([["/api/v1/identity/context","token",{signal:undefined}],["/api/v1/artist/growth/levels","token",{signal:undefined}]]);
  });
  it("rejects foreign roles and accounts before the registry call",async()=>{
    identity(artist,"customer");await expect(readGrowthRegistry("token",artist)).rejects.toThrow();
    identity(other);await expect(readGrowthRegistry("token",artist)).rejects.toThrow();
    expect(vi.mocked(apiJson).mock.calls.every(([path])=>path==="/api/v1/identity/context")).toBe(true);
  });
  it("fails closed on unavailable or malformed server data",async()=>{
    identity();vi.mocked(apiJson).mockRejectedValueOnce(new Error("network"));await expect(readGrowthRegistry("token",artist)).rejects.toThrow();
    identity();vi.mocked(apiJson).mockResolvedValueOnce({levels:[]});await expect(readGrowthRegistry("token",artist)).rejects.toThrow();
  });
  it("rejects cancelled sessions and invalid IDs",async()=>{
    const controller=new AbortController();controller.abort();await expect(readGrowthRegistry("token",artist,controller.signal)).rejects.toThrow();
    await expect(readGrowthRegistry("token","bad")).rejects.toThrow();
    expect(apiJson).not.toHaveBeenCalled();
  });
});
