import {beforeEach,describe,expect,it,vi} from "vitest";
vi.mock("../api/client",()=>({apiJson:vi.fn(),getApiBaseUrl:vi.fn()}));
vi.mock("expo-secure-store",()=>({getItemAsync:vi.fn(),setItemAsync:vi.fn(),deleteItemAsync:vi.fn()}));
import {apiJson,getApiBaseUrl} from "../api/client";
import * as SecureStore from "expo-secure-store";
import {dispatchServiceRequest,normalizeServiceDescription,parseServiceCommand,prepareServiceRequest,readPendingService,recoverServiceRequest} from "./service-request-journal";
const artist="00000000-0000-4000-8000-000000000001",id="00000000-0000-4000-8000-000000000002",serviceId="00000000-0000-4000-8000-000000000003",idempotencyKey="00000000-0000-4000-8000-000000000004";
const item={id:serviceId,title:"خدمت",description:"شرح خدمت"};
const command={idempotencyKey,serviceId,description:"درخواست"};
const at="2026-10-04T10:00:00.000Z";
const request={id,serviceId,title:item.title,description:command.description,status:"awaiting_assignment",version:0,createdAt:at,assignment:null,history:[{version:0,action:"created",createdAt:at}]};
const found={status:"found",request},unresolved={status:"unresolved"};
const root="/api/v1/artist/service-requests";
const store=new Map<string,string>();
function identity(userId=artist,activeRole="artist"){vi.mocked(apiJson).mockResolvedValueOnce({userId,activeRole});}
function writes(){return vi.mocked(apiJson).mock.calls.filter(([path,,init])=>path===root&&init?.method==="POST");}
async function prepare(){identity();vi.mocked(apiJson).mockResolvedValueOnce(item).mockResolvedValueOnce({idempotencyKey});return prepareServiceRequest("token",artist,item," درخواست ");}
beforeEach(()=>{
  vi.resetAllMocks();store.clear();vi.mocked(getApiBaseUrl).mockReturnValue("https://api.example.test");
  vi.mocked(SecureStore.getItemAsync).mockImplementation(async key=>store.get(key)??null);
  vi.mocked(SecureStore.setItemAsync).mockImplementation(async(key,value)=>{store.set(key,value);});
  vi.mocked(SecureStore.deleteItemAsync).mockImplementation(async key=>{store.delete(key);});
});
describe("service intake journal",()=>{
  it("normalizes exact commands and rejects invalid descriptions or extra fields",()=>{
    expect(normalizeServiceDescription(" درخواست ")).toBe(command.description);
    for(const bad of ["","a\nb","a\u202eb","x".repeat(2001)])expect(()=>normalizeServiceDescription(bad)).toThrow();
    expect(parseServiceCommand(command)).toEqual(command);
    expect(()=>parseServiceCommand({...command,price:0})).toThrow();
  });
  it("prepares only after fresh catalog read and verifies durable storage, without mutation",async()=>{
    expect(await prepare()).toEqual(command);
    expect([...store.values()]).toEqual([JSON.stringify(command)]);
    expect(writes()).toHaveLength(0);
    identity();expect(await readPendingService("token",artist)).toEqual(command);
  });
  it("blocks stale catalog and another pending command",async()=>{
    identity();vi.mocked(apiJson).mockResolvedValueOnce({...item,title:"changed"});
    await expect(prepareServiceRequest("token",artist,item,"درخواست")).rejects.toThrow();
    expect(store.size).toBe(0);
    await prepare();identity();await expect(prepareServiceRequest("token",artist,item,"درخواست")).rejects.toThrow();
    expect(writes()).toHaveLength(0);
  });
  it("dispatches only the persisted command, then proves key lineage and detail before clearing",async()=>{
    await prepare();identity();vi.mocked(apiJson).mockResolvedValueOnce(unresolved).mockResolvedValueOnce(request).mockResolvedValueOnce(found);identity();vi.mocked(apiJson).mockResolvedValueOnce(request);
    expect(await dispatchServiceRequest("token",artist,command)).toEqual(found);
    expect(writes()).toEqual([[root,"token",{method:"POST",body:JSON.stringify(command)}]]);
    expect(store.size).toBe(0);
  });
  it("recovers a lost reply after restart without another create",async()=>{
    await prepare();identity();vi.mocked(apiJson).mockResolvedValueOnce(unresolved).mockRejectedValueOnce(new Error("lost"));
    await expect(dispatchServiceRequest("token",artist,command)).rejects.toThrow("lost");
    expect(store.size).toBe(1);
    identity();expect(await readPendingService("token",artist)).toEqual(command);
    identity();vi.mocked(apiJson).mockResolvedValueOnce(found);identity();vi.mocked(apiJson).mockResolvedValueOnce(request);
    expect(await recoverServiceRequest("token",artist,command)).toEqual(found);
    expect(writes()).toHaveLength(1);expect(store.size).toBe(0);
  });
  it("preserves journal on unresolved, mismatched key lineage or mismatched independent detail",async()=>{
    await prepare();identity();vi.mocked(apiJson).mockResolvedValueOnce(unresolved);
    expect(await recoverServiceRequest("token",artist,command)).toEqual(unresolved);
    identity();vi.mocked(apiJson).mockResolvedValueOnce({...found,request:{...request,description:"changed"}});
    await expect(recoverServiceRequest("token",artist,command)).rejects.toThrow();
    identity();vi.mocked(apiJson).mockResolvedValueOnce(found);identity();vi.mocked(apiJson).mockResolvedValueOnce({...request,title:"changed"});
    await expect(recoverServiceRequest("token",artist,command)).rejects.toThrow();
    expect(store.size).toBe(1);expect(writes()).toHaveLength(0);
  });
  it("blocks modified commands, other account or origin and aborted sessions",async()=>{
    await prepare();identity();
    await expect(dispatchServiceRequest("token",artist,{...command,description:"changed"})).rejects.toThrow();
    identity(artist,"customer");await expect(readPendingService("token",artist)).rejects.toThrow();
    identity(serviceId);await expect(readPendingService("token",artist)).rejects.toThrow();
    vi.mocked(getApiBaseUrl).mockReturnValue("https://other.example.test");identity();
    expect(await readPendingService("token",artist)).toBeNull();
    const controller=new AbortController();controller.abort();await expect(dispatchServiceRequest("token",artist,command,controller.signal)).rejects.toThrow();
    expect(store.size).toBe(1);expect(writes()).toHaveLength(0);
  });
  it("fails closed if secure persistence cannot be verified",async()=>{
    vi.mocked(SecureStore.setItemAsync).mockResolvedValueOnce(undefined);
    await expect(prepare()).rejects.toThrow();
    expect(store.size).toBe(0);expect(writes()).toHaveLength(0);
  });
});
