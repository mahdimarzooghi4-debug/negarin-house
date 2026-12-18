import {describe,expect,it} from "vitest";
import {parseArtistOrderDetail,parseArtistOrders} from "./live-orders-data";
const id="00000000-0000-4000-8000-000000000001";
const valid={page:1,pageSize:20,hasMore:false,items:[{orderId:id,status:"preparing",version:2,createdAt:"2026-11-06T10:00:00.000Z",updatedAt:"2026-11-06T11:00:00.000Z",shipment:null,merchandiseSubtotalToman:"2450000",items:[{productId:id,title:"ظرف سفالی",quantity:2,unitPriceToman:"1225000",imageIds:[]}]}]};
describe("artist order response contract",()=>{
 it("parses the authoritative artist-scoped page and exact Toman amount",()=>{expect(parseArtistOrders(valid).items[0]?.merchandiseSubtotalToman).toBe("2450000");});
 it("fails closed on unsupported state, malformed money and invalid identity",()=>{
  expect(()=>parseArtistOrders({...valid,items:[{...valid.items[0],status:"delivered"}]})).toThrow();
  expect(()=>parseArtistOrders({...valid,items:[{...valid.items[0],merchandiseSubtotalToman:"2,450,000"}]})).toThrow();
  expect(()=>parseArtistOrders({...valid,items:[{...valid.items[0],orderId:"not-a-uuid"}]})).toThrow();
  expect(()=>parseArtistOrders({...valid,page:1001})).toThrow();
  expect(()=>parseArtistOrders({...valid,pageSize:51})).toThrow();
 });
});
describe("artist fulfillment detail response",()=>{
 const date="2026-11-06T11:00:00.000Z";
 const detail={
  ...valid.items[0]!,shippingAddress:{recipientName:"گیرندهٔ نمونه",recipientPhone:"09000000000",province:"تهران",city:"تهران",postalCode:"0000000000",fullAddress:"نشانی ساختگی"},
  history:[{version:2,fromStatus:"accepted",toStatus:"preparing",createdAt:date}],
  shipment:{id,customerVersion:1,status:"reported_dispatched",source:"artist_report",carrierVerified:false,carrierName:"حامل آزمایشی",trackingCode:"sample-1",reportedAt:date,
   receipt:null,issue:{kind:"delivery",description:"نمونه",status:"open",resolution:null,resolutionSummary:null,refundReview:null}}
 };
 it("preserves validated history, reported shipment and issue fields",()=>{
  const parsed=parseArtistOrderDetail(detail);
  expect(parsed.history).toEqual(detail.history);
  expect(parsed.shipment).toEqual(detail.shipment);
 });
 it("accepts a newly reported shipment before any customer action (version zero)",()=>{
  const shipment={...detail.shipment,customerVersion:0,issue:null};
  expect(parseArtistOrderDetail({...detail,shipment}).shipment).toEqual(shipment);
 });
 it("rejects malformed fulfillment fields rather than leaking unknown values to the panel",()=>{
  expect(()=>parseArtistOrderDetail({...detail,history:[{...detail.history[0],version:"2"}]})).toThrow();
  expect(()=>parseArtistOrderDetail({...detail,shipment:{...detail.shipment,customerVersion:"1"}})).toThrow();
  expect(()=>parseArtistOrderDetail({...detail,shipment:{...detail.shipment,customerVersion:-1}})).toThrow();
  expect(()=>parseArtistOrderDetail({...detail,shipment:{...detail.shipment,carrierName:{name:"unexpected"}}})).toThrow();
  expect(()=>parseArtistOrderDetail({...detail,shipment:{...detail.shipment,issue:{...detail.shipment.issue,description:[]}}})).toThrow();
 });
});
