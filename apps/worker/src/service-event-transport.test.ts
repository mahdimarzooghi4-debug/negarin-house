import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServiceEventQueue, createServiceEventWorker, SERVICE_EVENT_JOB, serviceEventJobId } from "@negarin/queue";
import { offerServiceEvents, processServiceEventJob } from "./service-event-transport.js";

describe("BP-01B PostgreSQL and Redis transport",()=>{
  let pool:Pool,redisUrl:string;
  beforeAll(()=>{
    if(!process.env.DATABASE_URL||!process.env.REDIS_URL)throw new Error("Database and Redis required");
    pool=new Pool({connectionString:process.env.DATABASE_URL,max:6,options:"-c timezone=UTC"});
    redisUrl=process.env.REDIS_URL;
  });
  afterAll(async()=>{await pool?.end();});
  async function fixture(){
    const user=randomUUID(),request=randomUUID(),id=randomUUID();
    const prefix=id.slice(0,-12);
    const suffix=BigInt("0x"+id.slice(-12));
    if(suffix===0n)throw new Error("fixture suffix must be positive");
    const after=prefix+(suffix-1n).toString(16).padStart(12,"0");
    const client=await pool.connect();
    try{
      await client.query("BEGIN");
      await client.query('INSERT INTO "identity_users" ("id","phone") VALUES ($1,$2)',[user,"transport-test-"+user]);
      await client.query('INSERT INTO "service_requests" ("id","artistUserId","createdByUserId","idempotencyKey","title","description") VALUES ($1,$2,$2,$3,\'fixture\',\'fixture\')',[request,user,randomUUID()]);
      await client.query('INSERT INTO "service_request_events" ("id","requestId","version","action","actorUserId","command","requestTraceId") VALUES ($1,$2,0,\'created\',$3,\'{}\'::jsonb,\'test\')',[id,request,user]);
      await client.query("COMMIT");
      return {id,after};
    }catch(error){await client.query("ROLLBACK");throw error;}finally{client.release();}
  }
  async function state(id:string){
    const r=await pool.query('SELECT o."state",o."attempts",r."consumer" FROM "service_event_outbox" o LEFT JOIN "service_event_receipts" r USING ("sourceEventId") WHERE o."sourceEventId"=$1',[id]);
    return r.rows[0];
  }
  const pointer=(id:string)=>({id:serviceEventJobId(id),name:SERVICE_EVENT_JOB,data:{sourceEventId:id}});
  it("uses a real queue, deduplicates offers, and reoffers a lost waiting job",async()=>{
    const {id,after}=await fixture(),name="service-events-test-"+randomUUID();
    const q=createServiceEventQueue(redisUrl,name);
    q.on("error",()=>{});
    let worker:ReturnType<typeof createServiceEventWorker>|undefined;
    try{
      await q.waitUntilReady();
      const offered=await offerServiceEvents(pool,q,after,1);
      expect(offered).toEqual({offered:1,next:id});
      await offerServiceEvents(pool,q,after,1);
      expect(await q.getWaitingCount()).toBe(1);
      expect(await state(id)).toEqual({state:"pending",attempts:0,consumer:null});
      const old=await q.getJob(serviceEventJobId(id));
      expect(old?.data).toEqual({sourceEventId:id});
      await old!.remove();
      expect(await q.getWaitingCount()).toBe(0);
      await offerServiceEvents(pool,q,after,1);
      expect(await q.getWaitingCount()).toBe(1);
      worker=createServiceEventWorker(redisUrl,job=>processServiceEventJob(pool,job),name);
      worker.on("error",()=>{});
      await worker.waitUntilReady();
      await expect.poll(()=>state(id),{timeout:10000}).toEqual({state:"processed",attempts:0,consumer:"service_event_v1"});
      expect(await processServiceEventJob(pool,pointer(id))).toBe("idle");
      expect((await pool.query('SELECT COUNT(*)::int AS count FROM "service_event_receipts" WHERE "sourceEventId"=$1',[id])).rows[0].count).toBe(1);
    }finally{
      if(worker)await worker.close();
      try{await q.obliterate({force:true});}finally{await q.close();}
    }
  },30000);
  it("keeps database pending on transport rejection and recovers on reoffer",async()=>{
    const {id,after}=await fixture();
    await expect(offerServiceEvents(pool,{async add(){throw new Error("simulated-redis-unavailable");}},after,1)).rejects.toThrow();
    expect(await state(id)).toEqual({state:"pending",attempts:0,consumer:null});
    const offered:string[]=[];
    expect(await offerServiceEvents(pool,{async add(name,data,options){expect(name).toBe(SERVICE_EVENT_JOB);expect(options.jobId).toBe(serviceEventJobId(data.sourceEventId));offered.push(data.sourceEventId);}},after,1)).toEqual({offered:1,next:id});
    expect(offered).toEqual([id]);
    expect(await processServiceEventJob(pool,pointer(id))).toBe("processed");
  });
  it("rejects malformed, mismatched and extra-field pointers without touching the event",async()=>{
    const {id}=await fixture(),valid=pointer(id);
    for(const job of [{...valid,name:"unknown"},{...valid,id:"wrong"},{...valid,data:{sourceEventId:id,description:"not allowed"}},{...valid,data:{sourceEventId:"invalid"}}])
      await expect(processServiceEventJob(pool,job)).rejects.toThrow();
    expect(await state(id)).toEqual({state:"pending",attempts:0,consumer:null});
    expect(await processServiceEventJob(pool,pointer(randomUUID()))).toBe("idle");
    expect(await processServiceEventJob(pool,valid)).toBe("processed");
  });
  it("concurrent valid pointer deliveries commit a single internal receipt",async()=>{
    const {id}=await fixture();
    const results=await Promise.all(Array.from({length:6},()=>processServiceEventJob(pool,pointer(id))));
    expect(results.filter(x=>x==="processed")).toHaveLength(1);
    expect(await state(id)).toEqual({state:"processed",attempts:0,consumer:"service_event_v1"});
  });
  it("rejects invalid scan limits before accessing the database",async()=>{
    const queue={async add(){throw new Error("must not enqueue");}};
    for(const limit of [0,51,1.5])await expect(offerServiceEvents(pool,queue,null,limit)).rejects.toThrow("invalid-offer-limit");
  });
});
