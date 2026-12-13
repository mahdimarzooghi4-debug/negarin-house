import {beforeEach,describe,expect,it,vi} from "vitest";
vi.mock("../api/client",()=>({apiJson:vi.fn()}));
import {apiJson} from "../api/client";
import {parseDeliverableLease,readDeliverableLease,parseCatalogItem,parseServicePage,parseServiceRequest,readServicePage,readServiceRequest} from "./artist-services";
const artist="00000000-0000-4000-8000-000000000001";
const id="00000000-0000-4000-8000-000000000002";
const serviceId="00000000-0000-4000-8000-000000000003";
const assignmentId="00000000-0000-4000-8000-000000000004";
const fileId="00000000-0000-4000-8000-000000000005";
const at="2026-10-04T10:00:00.000Z";
const end="2026-10-04T11:00:00.000Z";
const item={id:serviceId,title:"تولید محتوا",description:"شرح خدمت"};
const created={version:0,action:"created",createdAt:at};
const initial={id,serviceId,title:item.title,description:"درخواست هنرمند",status:"awaiting_assignment",version:0,createdAt:at,assignment:null,history:[created]};
const assigned={...initial,status:"assigned",version:1,assignment:{id:assignmentId,status:"assigned",responseSummary:null,execution:null},history:[created,{version:1,action:"assigned",createdAt:at}]};
const file={id:fileId,label:"گزارش",contentType:"text/plain; charset=utf-8",byteLength:123,sha256:"a".repeat(64),uploadedExecutionVersion:3,createdAt:at};
const event=(version:number,fromStatus:string|null,toStatus:string,fileIds:string[]=[])=>({fileIds,version,fromStatus,toStatus,summary:"گزارش",createdAt:at});
const execution={status:"completed",version:5,scheduledStart:at,scheduledEnd:end,scheduleSource:"partner_proposal",scheduleSummary:"زمان‌بندی",progressSummary:"پیشرفت",submissionSummary:"تحویل",submissionKind:"report_with_files",progressSource:"partner_report",reviewSummary:"بررسی",completionSource:"staff_review",updatedAt:end,submittedFileIds:[fileId],files:[file],history:[event(0,null,"accepted"),event(1,"accepted","scheduled"),event(2,"scheduled","in_progress"),event(4,"in_progress","submitted",[fileId]),event(5,"submitted","completed",[fileId])]};
const accepted={...assigned,status:"accepted",version:2,history:[...assigned.history,{version:2,action:"accepted",createdAt:at}],assignment:{id:assignmentId,status:"accepted",responseSummary:"پذیرفته شد",execution}};
const page=(items:unknown[],number=1)=>({page:number,pageSize:20,hasMore:false,items});
function identity(userId=artist,activeRole="artist"){vi.mocked(apiJson).mockResolvedValueOnce({userId,activeRole});}
beforeEach(()=>vi.resetAllMocks());
describe("artist service read contracts",()=>{
  it("accepts only minimal active catalog fields and exact page shape",()=>{
    expect(parseCatalogItem(item)).toEqual(item);
    expect(parseServicePage(page([item]),1,parseCatalogItem)).toEqual(page([item]));
    for(const bad of [{...item,price:0},{...item,available:true},{...item,description:"\ntext"},{...item,id:"bad"}])expect(()=>parseCatalogItem(bad)).toThrow();
    for(const bad of [page([item,item]),{...page([item]),hasMore:true},{...page([item]),pageSize:50},page([item],2)])expect(()=>parseServicePage(bad,1,parseCatalogItem)).toThrow();
  });
  it("preserves historical null service and independent assignment state",()=>{
    expect(parseServiceRequest(initial)).toEqual(initial);
    expect(parseServiceRequest({...initial,serviceId:null}).serviceId).toBeNull();
    expect(parseServiceRequest(assigned)).toEqual(assigned);
    const declined={...initial,version:2,history:[...assigned.history,{version:2,action:"declined",createdAt:at}]};
    expect(parseServiceRequest(declined)).toEqual(declined);
  });
  it("shows staff-confirmed completion independently from accepted request and allows omitted upload revisions",()=>{
    expect(parseServiceRequest(accepted)).toEqual(accepted);
    expect(parseServiceRequest(accepted).assignment?.execution?.history.map(e=>e.version)).toEqual([0,1,2,4,5]);
  });
  it("rejects staff-only fields at every nesting level",()=>{
    for(const bad of [{...initial,internalNote:"private"},{...initial,artistUserId:artist},{...initial,history:[{...created,actorUserId:artist}]},{...assigned,assignment:{...assigned.assignment,partnerUserId:artist}},{...accepted,assignment:{...accepted.assignment,execution:{...execution,files:[{...file,objectKey:"private"}]}}}])expect(()=>parseServiceRequest(bad)).toThrow();
  });
  it("rejects contradictory state, missing history and invalid schedule",()=>{
    for(const bad of [{...initial,version:1},{...initial,status:"accepted"},{...assigned,history:[created,{version:1,action:"declined",createdAt:at}]},{...accepted,assignment:{...accepted.assignment,execution:{...execution,completionSource:null}}},{...accepted,assignment:{...accepted.assignment,execution:{...execution,scheduledEnd:at}}}])expect(()=>parseServiceRequest(bad)).toThrow();
  });
  it("rejects unsubmitted files and missing submitted-file metadata",()=>{
    const draft={...file,id:"00000000-0000-4000-8000-000000000006"};
    for(const e of [{...execution,files:[file,draft]},{...execution,files:[]},{...execution,files:[{...file,sha256:"invalid"}]},{...execution,files:[{...file,contentType:"application/pdf"}]}])expect(()=>parseServiceRequest({...accepted,assignment:{...accepted.assignment,execution:e}})).toThrow();
  });
  it("reads exact artist catalog and request pages without mutations",async()=>{
    identity();vi.mocked(apiJson).mockResolvedValueOnce(page([item],2));
    expect(await readServicePage("token",artist,"catalog",2)).toEqual({kind:"catalog",data:page([item],2)});
    identity();vi.mocked(apiJson).mockResolvedValueOnce(page([initial]));
    expect(await readServicePage("token",artist,"requests",1)).toEqual({kind:"requests",data:page([initial])});
    expect(vi.mocked(apiJson).mock.calls.map(([path])=>path)).toEqual(["/api/v1/identity/context","/api/v1/artist/service-catalog?page=2&pageSize=20","/api/v1/identity/context","/api/v1/artist/service-requests?page=1&pageSize=20"]);
    expect(vi.mocked(apiJson).mock.calls.every(([,token,init])=>token==="token"&&!init?.method)).toBe(true);
  });
  it("requires independent detail identity and rejects foreign roles/accounts",async()=>{
    identity();vi.mocked(apiJson).mockResolvedValueOnce(initial);
    expect(await readServiceRequest("token",artist,id)).toEqual(initial);
    identity();vi.mocked(apiJson).mockResolvedValueOnce({...initial,id:serviceId});
    await expect(readServiceRequest("token",artist,id)).rejects.toThrow();
    identity(artist,"customer");await expect(readServiceRequest("token",artist,id)).rejects.toThrow();
    identity(serviceId);await expect(readServicePage("token",artist,"catalog",1)).rejects.toThrow();
    expect(vi.mocked(apiJson).mock.calls.filter(([path])=>path.includes("/service-requests/"))).toHaveLength(2);
  });
  it("validates the signed lease against every immutable file field and exact TTL",()=>{
    const now=Date.now(),url="https://private.example.test/file?sig=example";
    const raw={...file,url,expiresInSeconds:300};
    expect(parseDeliverableLease(raw,parseServiceRequest(accepted).assignment!.execution!.files[0]!,now)).toEqual({file,url,expiresAt:now+300000});
    for(const bad of [{...raw,sha256:"b".repeat(64)},{...raw,byteLength:124},{...raw,expiresInSeconds:301},{...raw,url:"http://example.test/a"},{...raw,url:"https://user@example.test/a"},{...raw,url:"https://example.test/a#fragment"},{...raw,objectKey:"private"}])
      expect(()=>parseDeliverableLease(bad,parseServiceRequest(accepted).assignment!.execution!.files[0]!,now)).toThrow();
  });
  it("independently checks ownership and submitted file lineage before private lease read",async()=>{
    const expected=parseServiceRequest(accepted).assignment!.execution!.files[0]!;
    identity();vi.mocked(apiJson).mockResolvedValueOnce(accepted).mockResolvedValueOnce({...file,url:"https://private.example.test/file",expiresInSeconds:300});
    expect((await readDeliverableLease("token",artist,id,assignmentId,expected)).file).toEqual(expected);
    expect(vi.mocked(apiJson)).toHaveBeenLastCalledWith("/api/v1/artist/service-assignments/"+assignmentId+"/files/"+fileId,"token",{signal:undefined});
  });
  it("does not request a storage lease for a stale file, foreign assignment or unaccepted request",async()=>{
    const expected=parseServiceRequest(accepted).assignment!.execution!.files[0]!;
    identity();vi.mocked(apiJson).mockResolvedValueOnce(accepted);
    await expect(readDeliverableLease("token",artist,id,serviceId,expected)).rejects.toThrow();
    identity();vi.mocked(apiJson).mockResolvedValueOnce(accepted);
    await expect(readDeliverableLease("token",artist,id,assignmentId,{...expected,label:"changed"})).rejects.toThrow();
    identity();vi.mocked(apiJson).mockResolvedValueOnce(assigned);
    await expect(readDeliverableLease("token",artist,id,assignmentId,expected)).rejects.toThrow();
    expect(vi.mocked(apiJson).mock.calls.filter(([path])=>path.includes("/files/"))).toHaveLength(0);
  });
  it("does not read invalid pages or cancelled sessions",async()=>{
    await expect(readServicePage("token",artist,"catalog",1001)).rejects.toThrow();
    const controller=new AbortController();controller.abort();
    await expect(readServiceRequest("token",artist,id,controller.signal)).rejects.toThrow();
    expect(apiJson).not.toHaveBeenCalled();
  });
});
