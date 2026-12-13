import type { Pool } from "pg";
import { parseServiceEventJob, serviceEventJobId, SERVICE_EVENT_JOB, type ServiceEventJobData } from "@negarin/queue";
import { processServiceEvent } from "./service-event-outbox.js";

export type EventQueue = {
  add(name:string,data:ServiceEventJobData,options:{jobId:string}):Promise<unknown>;
};

// The database is the only delivery authority. No dispatch marker is committed
// merely because Redis accepted a job. A bounded rotating scan reoffers pending
// records after queue loss, transient outages, and worker crashes.
export async function offerServiceEvents(pool:Pool,queue:EventQueue,after:string|null=null,limit=50){
  if(!Number.isInteger(limit)||limit<1||limit>50)throw new Error("invalid-offer-limit");
  const rows=await pool.query<{sourceEventId:string}>(`
    SELECT "sourceEventId" FROM "service_event_outbox"
    WHERE "state"='pending' AND "availableAt"<=CURRENT_TIMESTAMP
      AND ($1::uuid IS NULL OR "sourceEventId">$1::uuid)
    ORDER BY "sourceEventId" LIMIT $2
  `,[after,limit]);
  let offered=0;
  // No database transaction or lock is held during Redis I/O.
  for(const row of rows.rows){
    await queue.add(SERVICE_EVENT_JOB,{sourceEventId:row.sourceEventId},{jobId:serviceEventJobId(row.sourceEventId)});
    offered++;
  }
  return {offered,next:rows.rows.length===limit?rows.rows.at(-1)!.sourceEventId:null};
}

export async function processServiceEventJob(pool:Pool,job:{id?:string;name:string;data:unknown}){
  const pointer=parseServiceEventJob(job);
  // A stale/duplicate/missing/not-yet-due pointer is harmless. Queue completion
  // is never treated as evidence of database completion.
  return processServiceEvent(pool,pointer.sourceEventId);
}
