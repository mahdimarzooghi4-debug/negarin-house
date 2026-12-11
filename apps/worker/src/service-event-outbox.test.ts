import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Pool, type PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { processServiceEvent } from "./service-event-outbox.js";

describe("service event outbox / real PostgreSQL",()=>{
  let pool:Pool;
  beforeAll(()=>{
    if(!process.env.DATABASE_URL)throw new Error("DATABASE_URL required for outbox integration tests");
    pool=new Pool({connectionString:process.env.DATABASE_URL,max:8});
  });
  afterAll(async()=>{await pool?.end();});
  async function source(client:PoolClient,version=0){
    const user=randomUUID(),request=randomUUID(),event=randomUUID();
    // Unique fixture, no real OTP, no external operation.
    await client.query('INSERT INTO "identity_users" ("id","phone") VALUES ($1,$2)',[user,"outbox-test-"+user]);
    await client.query('INSERT INTO "service_requests" ("id","artistUserId","createdByUserId","idempotencyKey","title","description") VALUES ($1,$2,$2,$3,\'fixture\',\'fixture\')',[request,user,randomUUID()]);
    await client.query('INSERT INTO "service_request_events" ("id","requestId","version","action","actorUserId","command","requestTraceId") VALUES ($1,$2,$3,\'created\',$4,\'{}\'::jsonb,\'test\')',[event,request,version,user]);
    return event;
  }
  async function committed(version=0){
    const client=await pool.connect();
    try{await client.query("BEGIN");const id=await source(client,version);await client.query("COMMIT");return id;}
    catch(e){await client.query("ROLLBACK");throw e;}finally{client.release();}
  }
  async function status(id:string){
    const result=await pool.query('SELECT o."state",o."attempts",o."lastFailure",o."processedAt",o."failedAt",r."consumer" FROM "service_event_outbox" o LEFT JOIN "service_event_receipts" r USING ("sourceEventId") WHERE o."sourceEventId"=$1',[id]);
    return result.rows[0];
  }
  it("writes outbox atomically and never exposes a rolled back source",async()=>{
    const client=await pool.connect();
    let id="";
    try{
      await client.query("BEGIN");id=await source(client);
      expect((await client.query('SELECT "state" FROM "service_event_outbox" WHERE "sourceEventId"=$1',[id])).rows).toEqual([{state:"pending"}]);
      expect(await status(id)).toBeUndefined();
      await client.query("ROLLBACK");
    }finally{client.release();}
    expect(await status(id)).toBeUndefined();
    expect((await pool.query('SELECT 1 FROM "service_request_events" WHERE "id"=$1',[id])).rowCount).toBe(0);
  });
  it("concurrent consumers produce exactly one durable receipt and no replay",async()=>{
    const id=await committed();
    const results=await Promise.all(Array.from({length:6},()=>processServiceEvent(pool,id)));
    expect(results.filter(x=>x==="processed")).toHaveLength(1);
    expect(await processServiceEvent(pool,id)).toBe("idle");
    expect(await status(id)).toMatchObject({state:"processed",attempts:0,lastFailure:null,consumer:"service_event_v1",failedAt:null});
    expect((await pool.query('SELECT COUNT(*)::int AS count FROM "service_event_receipts" WHERE "sourceEventId"=$1',[id])).rows[0].count).toBe(1);
    await expect(pool.query('DELETE FROM "service_event_receipts" WHERE "sourceEventId"=$1',[id])).rejects.toThrow();
    await expect(pool.query('UPDATE "service_event_outbox" SET "state"=\'pending\' WHERE "sourceEventId"=$1',[id])).rejects.toThrow();
  });
  it("does not commit an orphan receipt or a processed state without matching receipt",async()=>{
    const id=await committed();
    await expect(pool.query('INSERT INTO "service_event_receipts" ("sourceEventId") VALUES ($1)',[id])).rejects.toThrow();
    await expect(pool.query('UPDATE "service_event_outbox" SET "state"=\'processed\',"processedAt"=CURRENT_TIMESTAMP WHERE "sourceEventId"=$1',[id])).rejects.toThrow();
    expect(await status(id)).toMatchObject({state:"pending",consumer:null});
    expect(await processServiceEvent(pool,id)).toBe("processed");
  });
  it("recovers a claim after transaction rollback, without recording an attempt",async()=>{
    const id=await committed(),client=await pool.connect();
    try{
      await client.query("BEGIN");
      await client.query('SELECT 1 FROM "service_event_outbox" WHERE "sourceEventId"=$1 FOR UPDATE',[id]);
      expect(await processServiceEvent(pool,id)).toBe("idle");
      await client.query("ROLLBACK");
    }finally{client.release();}
    expect(await processServiceEvent(pool,id)).toBe("processed");
    expect(await status(id)).toMatchObject({attempts:0,consumer:"service_event_v1"});
  });
  it("processes an explicitly reopened generation without erasing the prior terminal failure",async()=>{
    const id=await committed();
    for(let i=1;i<=5;i++)await pool.query('UPDATE "service_event_outbox" SET "attempts"=$2, "state"=CASE WHEN $2=5 THEN \'dead\' ELSE \'pending\' END, "lastFailure"=\'internal_consumer_failed\', "failedAt"=CASE WHEN $2=5 THEN CURRENT_TIMESTAMP ELSE NULL END WHERE "sourceEventId"=$1::uuid',[id,i]);
    expect(await processServiceEvent(pool,id)).toBe("idle");
    const auditId=randomUUID();
    await pool.query('INSERT INTO "service_event_redrives" ("id","sourceEventId","generation","idempotencyKey","actorUserId","reason","priorFailedAt","priorAttempts","priorFailure") SELECT $2,o."sourceEventId",o."generation"+1,$3,e."actorUserId",\'Test repair\',o."failedAt",o."attempts",o."lastFailure" FROM "service_event_outbox" o JOIN "service_request_events" e ON e."id"=o."sourceEventId" WHERE o."sourceEventId"=$1',[id,auditId,randomUUID()]);
    const results=await Promise.all(Array.from({length:6},()=>processServiceEvent(pool,id)));
    expect(results.filter(x=>x==="processed")).toHaveLength(1);
    expect(await status(id)).toMatchObject({state:"processed",attempts:0,consumer:"service_event_v1"});
    const audit=await pool.query('SELECT "generation","priorAttempts","priorFailure" FROM "service_event_redrives" WHERE "id"=$1',[auditId]);
    expect(audit.rows).toEqual([{generation:1,priorAttempts:5,priorFailure:"internal_consumer_failed"}]);
    await expect(pool.query('UPDATE "service_event_redrives" SET "reason"=\'changed\' WHERE "id"=$1',[auditId])).rejects.toThrow();
  });
  it("schedules bounded retry and retains terminal failure without a false receipt",async()=>{
    // Deliberately malformed fixture (created event at nonzero revision).
    const id=await committed(1);
    expect(await processServiceEvent(pool,id)).toBe("retry");
    expect(await status(id)).toMatchObject({state:"pending",attempts:1,lastFailure:"internal_consumer_failed",consumer:null});
    expect(await processServiceEvent(pool,id)).toBe("idle");
    // Simulate prior failed attempts already due, without sleeping or bypassing the DB transition guard.
    for(let i=2;i<=4;i++)await pool.query('UPDATE "service_event_outbox" SET "attempts"=$2,"availableAt"=CURRENT_TIMESTAMP - INTERVAL \'1 second\' WHERE "sourceEventId"=$1',[id,i]);
    expect(await processServiceEvent(pool,id)).toBe("dead");
    expect(await status(id)).toMatchObject({state:"dead",attempts:5,lastFailure:"internal_consumer_failed",consumer:null,processedAt:null});
    expect(await processServiceEvent(pool,id)).toBe("idle");
    await expect(pool.query('DELETE FROM "service_event_outbox" WHERE "sourceEventId"=$1',[id])).rejects.toThrow();
  });
});
