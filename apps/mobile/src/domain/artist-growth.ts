import { apiJson } from "../api/client";
import { parseIdentityContext } from "../auth/identity";
import { isUuid } from "../customer/commerce-types";

// Wire-contract validation only. The backend registry remains the source of displayed values.
// A change to this closed vocabulary requires an explicit contract revision.
const expectedNames = ["جوانه", "شکوفه", "سرو زرین", "سفیر جهانی"] as const;
export type GrowthLevel = {order:1|2|3|4;name:typeof expectedNames[number]};
export type GrowthRegistry = {purchasable:false;levels:GrowthLevel[]};
function check(ok:unknown):asserts ok {if(!ok)throw new Error("پاسخ رجیستری رشد معتبر نیست.");}
function record(v:unknown,keys:readonly string[]):Record<string,unknown>{
  check(v!==null&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.prototype.hasOwnProperty.call(v,k)));
  return v as Record<string,unknown>;
}
export function parseGrowthRegistry(value:unknown):GrowthRegistry{
  const x=record(value,["purchasable","levels"]);
  check(x.purchasable===false&&Array.isArray(x.levels)&&x.levels.length===expectedNames.length);
  const levels=x.levels.map((v,i):GrowthLevel=>{
    const level=record(v,["order","name"]);
    check(level.order===i+1&&level.name===expectedNames[i]);
    return {order:level.order as GrowthLevel["order"],name:level.name as GrowthLevel["name"]};
  });
  return {purchasable:false,levels};
}
export async function readGrowthRegistry(token:string,artistId:string,signal?:AbortSignal):Promise<GrowthRegistry>{
  check(isUuid(artistId)&&!signal?.aborted);
  const identity=parseIdentityContext(await apiJson("/api/v1/identity/context",token,{signal}));
  check(identity.activeRole==="artist"&&identity.userId===artistId&&!signal?.aborted);
  const registry=parseGrowthRegistry(await apiJson("/api/v1/artist/growth/levels",token,{signal}));
  check(!signal?.aborted);
  return registry;
}
