import type { Pool, PoolClient } from "pg";

export type ProcessResult = "idle" | "processed" | "retry" | "dead";
type Source = {sourceEventId:string;attempts:number;action:string;version:number;assignmentId:string|null};
const actions = new Set(["created","assigned","accepted","declined"]);

// This internal consumer attests processing of the immutable source only.
// It performs no external delivery or business-state change.
async function consume(client:PoolClient,source:Source):Promise<void>{
  if(!actions.has(source.action)||!Number.isInteger(source.version)||source.version<0||
    (source.action==="created"?(source.version!==0||source.assignmentId!==null):(source.version===0||source.assignmentId===null))){
    throw new Error("invalid-source");
  }
  await client.query('INSERT INTO "service_event_receipts" ("sourceEventId") VALUES ($1::uuid)',[source.sourceEventId]);
  const result=await client.query(
    'UPDATE "service_event_outbox" o SET "state"=\'processed\', "processedAt"=r."processedAt", "lastFailure"=NULL FROM "service_event_receipts" r WHERE o."sourceEventId"=$1::uuid AND r."sourceEventId"=o."sourceEventId" AND o."state"=\'pending\'',
    [source.sourceEventId]);
  if(result.rowCount!==1)throw new Error("processing-state-changed");
}

// One small database-only transaction, no remote calls under a row lock.
// Optional source filter is internal/test-only, never exposed as an API.
export async function processServiceEvent(pool:Pool,sourceId?:string):Promise<ProcessResult>{
  const client=await pool.connect();
  let destroy=false;
  try{
    await client.query("BEGIN");
    await client.query("SET LOCAL TIME ZONE 'UTC'");
    await client.query("SET LOCAL statement_timeout = '10s'");
    await client.query("SET LOCAL lock_timeout = '2s'");
    const result=await client.query<Source>(`
      SELECT o."sourceEventId",o."attempts",e."action",e."version",e."assignmentId"
      FROM "service_event_outbox" o JOIN "service_request_events" e ON e."id"=o."sourceEventId"
      WHERE o."state"='pending' AND o."availableAt"<=CURRENT_TIMESTAMP
        AND ($1::uuid IS NULL OR o."sourceEventId"=$1::uuid)
      ORDER BY o."availableAt",o."sourceEventId" LIMIT 1 FOR UPDATE OF o SKIP LOCKED
    `,[sourceId??null]);
    const source=result.rows[0];
    if(!source){await client.query("COMMIT");return "idle";}
    await client.query("SAVEPOINT consumer");
    try{
      await consume(client,source);
    }catch{
      // Roll back any partial receipt. Retry scheduling is part of the same transaction.
      await client.query("ROLLBACK TO SAVEPOINT consumer");
      const next=source.attempts+1;
      const updated=await client.query(`
        UPDATE "service_event_outbox" SET "attempts"=$2,
          "state"=CASE WHEN $2=5 THEN 'dead' ELSE 'pending' END,
          "availableAt"=CURRENT_TIMESTAMP + ($3::integer * INTERVAL '1 second'),
          "failedAt"=CASE WHEN $2=5 THEN CURRENT_TIMESTAMP ELSE NULL END,
          "lastFailure"='internal_consumer_failed'
        WHERE "sourceEventId"=$1::uuid AND "state"='pending'
      `,[source.sourceEventId,next,Math.min(300,5*2**source.attempts)]);
      if(updated.rowCount!==1)throw new Error("retry-state-changed");
      await client.query("COMMIT");
      return next===5?"dead":"retry";
    }
    await client.query("COMMIT");
    return "processed";
  }catch(error){
    try{await client.query("ROLLBACK");}catch{destroy=true;}
    throw error;
  }finally{client.release(destroy);}
}

export async function serviceEventCounts(pool:Pool){
  const result=await pool.query<{state:string;count:string}>('SELECT "state",COUNT(*)::text AS count FROM "service_event_outbox" GROUP BY "state"');
  const counts={pending:"0",processed:"0",dead:"0"};
  for(const row of result.rows){
    if(row.state==="pending"||row.state==="processed"||row.state==="dead")counts[row.state]=row.count;
  }
  return counts;
}
