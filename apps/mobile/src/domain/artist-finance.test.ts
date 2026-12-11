import {beforeEach,describe,expect,it,vi} from "vitest";
vi.mock("../api/client",()=>({apiJson:vi.fn()}));
import {apiJson} from "../api/client";
import {parseFinancePosition,parseFinancePage,readFinancePage,readFinancePosition} from "./artist-finance";
const artist="00000000-0000-4000-8000-000000000001",id="00000000-0000-4000-8000-000000000002",productId="00000000-0000-4000-8000-000000000003";
const at="2026-10-04T10:00:00.000Z",gross="9007199254740993";
const position={orderId:id,currency:"toman",createdAt:at,paidAt:at,preparationStatus:"ready_for_dispatch",customerReceiptConfirmed:true,merchandiseSubtotalToman:gross,approvedRefundToman:"0",remainingMerchandiseToman:gross,reviewableForSettlementToman:gross,commissionToman:"0",shippingAllocationToman:null,recordedRefundExecutedToman:"0",recordedSettledToman:"0",settlementStatus:"awaiting_finance_review",holds:[],items:[{productId,title:"اثر",quantity:1,unitPriceToman:gross}]};
const page={page:1,pageSize:20,hasMore:false,items:[position],pageTotals:{merchandiseSubtotalToman:gross,approvedRefundToman:"0",reviewableForSettlementToman:gross}};
const root="/api/v1/artist/finance/orders";
function identity(userId=artist,activeRole="artist"){vi.mocked(apiJson).mockResolvedValueOnce({userId,activeRole});}
beforeEach(()=>vi.resetAllMocks());
describe("native read-only artist finance",()=>{
  it("preserves exact amounts above 2^53 and distinguishes reviewable from paid-out",()=>{
    expect(parseFinancePosition(position)).toEqual(position);
    expect(parseFinancePage(page,1)).toEqual(page);
  });
  it("displays approved refund separately from recorded execution and blocks settlement review",()=>{
    const blocked={...position,approvedRefundToman:"1",remainingMerchandiseToman:"9007199254740992",reviewableForSettlementToman:"0",settlementStatus:"blocked",holds:["approved_refund_not_executed"]};
    expect(parseFinancePosition(blocked)).toEqual(blocked);
  });
  it("preserves inconsistent server facts but never displays an invented remaining amount",()=>{
    const invalid={...position,approvedRefundToman:"9007199254740994",remainingMerchandiseToman:null,reviewableForSettlementToman:"0",settlementStatus:"blocked",holds:["approved_refund_not_executed","financial_records_inconsistent"]};
    expect(parseFinancePosition(invalid)).toEqual(invalid);
    const negative={...position,approvedRefundToman:"-1",remainingMerchandiseToman:null,reviewableForSettlementToman:"0",settlementStatus:"blocked",holds:["financial_records_inconsistent"]};
    expect(parseFinancePosition(negative)).toEqual(negative);
    expect(()=>parseFinancePosition({...invalid,remainingMerchandiseToman:"0"})).toThrow();
  });
  it("requires hold reason and receipt consistency without inferring other evidence",()=>{
    const blocked={...position,customerReceiptConfirmed:false,reviewableForSettlementToman:"0",settlementStatus:"blocked",holds:["customer_receipt_missing","payment_evidence_missing_or_inconsistent"]};
    expect(parseFinancePosition(blocked)).toEqual(blocked);
    for(const bad of [{...blocked,holds:["customer_receipt_missing","customer_receipt_missing"]},{...blocked,holds:["unknown"]},{...blocked,holds:[]},{...blocked,reviewableForSettlementToman:gross},{...blocked,settlementStatus:"awaiting_finance_review"}])expect(()=>parseFinancePosition(bad)).toThrow();
  });
  it("rejects commercial invention, private fields and contradictory line snapshots",()=>{
    for(const bad of [{...position,currency:"rial"},{...position,commissionToman:"1"},{...position,shippingAllocationToman:"0"},{...position,recordedSettledToman:gross},{...position,artistUserId:artist},{...position,customerPhone:"private"},{...position,items:[{...position.items[0],quantity:2}]},{...position,items:[{...position.items[0],address:"private"}]},{...position,merchandiseSubtotalToman:9007199254740992},{...position,paidAt:"invalid"}])expect(()=>parseFinancePosition(bad)).toThrow();
  });
  it("validates page totals only against displayed rows and rejects duplicate or malformed pages",()=>{
    for(const bad of [{...page,page:2},{...page,pageSize:50},{...page,hasMore:true},{...page,items:[position,position]},{...page,pageTotals:{...page.pageTotals,merchandiseSubtotalToman:"9007199254740992"}},{...page,pageTotals:{...page.pageTotals,accountBalance:"0"}}])expect(()=>parseFinancePage(bad,1)).toThrow();
    const empty={...page,items:[],pageTotals:{merchandiseSubtotalToman:"0",approvedRefundToman:"0",reviewableForSettlementToman:"0"}};
    expect(parseFinancePage(empty,1)).toEqual(empty);
  });
  it("reads exact authorized list and detail paths without any financial mutation",async()=>{
    identity();vi.mocked(apiJson).mockResolvedValueOnce(page);
    expect(await readFinancePage("token",artist,1)).toEqual(page);
    identity();vi.mocked(apiJson).mockResolvedValueOnce(position);
    expect(await readFinancePosition("token",artist,id)).toEqual(position);
    expect(vi.mocked(apiJson).mock.calls.map(([path])=>path)).toEqual(["/api/v1/identity/context",root+"?page=1&pageSize=20","/api/v1/identity/context",root+"/"+id]);
    expect(vi.mocked(apiJson).mock.calls.every(([,token,init])=>token==="token"&&!init?.method)).toBe(true);
  });
  it("rejects role/account changes and mismatched detail identity",async()=>{
    identity(artist,"customer");await expect(readFinancePage("token",artist,1)).rejects.toThrow();
    identity(productId);await expect(readFinancePosition("token",artist,id)).rejects.toThrow();
    identity();vi.mocked(apiJson).mockResolvedValueOnce({...position,orderId:productId});
    await expect(readFinancePosition("token",artist,id)).rejects.toThrow();
    expect(vi.mocked(apiJson).mock.calls.filter(([path])=>path.startsWith(root))).toHaveLength(1);
  });
  it("blocks invalid pages, invalid IDs and aborted sessions before any read",async()=>{
    await expect(readFinancePage("token",artist,1001)).rejects.toThrow();
    await expect(readFinancePosition("token",artist,"bad")).rejects.toThrow();
    const controller=new AbortController();controller.abort();await expect(readFinancePage("token",artist,1,controller.signal)).rejects.toThrow();
    expect(apiJson).not.toHaveBeenCalled();
  });
});
