import "dotenv/config";
import { Pool } from "pg";
import { serviceEventCounts } from "./service-event-outbox.js";
import { offerServiceEvents, processServiceEventJob } from "./service-event-transport.js";
import { loadConfig } from "@negarin/config";
import { startNodeTelemetry } from "@negarin/observability";
import { createFoundationWorker, FOUNDATION_QUEUE, createServiceEventQueue, createServiceEventWorker } from "@negarin/queue";

const config = loadConfig();
const telemetry = await startNodeTelemetry("negarin-worker");
const worker = createFoundationWorker(config.REDIS_URL);

// PostgreSQL retains authority even if Redis loses all pending jobs.
const pool = new Pool({ connectionString: config.DATABASE_URL, max: 4, connectionTimeoutMillis: 5000,
  options: "-c timezone=UTC -c statement_timeout=10000" });
pool.on("error", () => console.error(JSON.stringify({ event: "service.outbox.pool_error" })));
let producer:ReturnType<typeof createServiceEventQueue>|undefined;
function getProducer(){
  if(!producer){
    producer=createServiceEventQueue(config.REDIS_URL);
    producer.on("error",()=>console.error(JSON.stringify({event:"service.outbox.queue_error"})));
  }
  return producer;
}
const serviceWorker=createServiceEventWorker(config.REDIS_URL,async job=>{
  const result=await processServiceEventJob(pool,job);
  if(result==="dead"||result==="retry")console.warn(JSON.stringify({event:"service.outbox."+result}));
  return result;
});
serviceWorker.on("error",()=>console.error(JSON.stringify({event:"service.outbox.worker_error"})));
serviceWorker.on("failed",()=>console.warn(JSON.stringify({event:"service.outbox.job_failed"})));
let stopped=false;
let running:Promise<void>|undefined;
let cursor:string|null=null;
let lastReport=0;
async function drain(){
  if(stopped||running)return;
  running=(async()=>{
    try{
      const result=await offerServiceEvents(pool,getProducer(),cursor);
      cursor=result.next;
    }catch{
      // Do not advance the scan on an ambiguous offer. A future sweep retries
      // the same deterministic job IDs. Recreate failed producer connections.
      console.error(JSON.stringify({event:"service.outbox.offer_failed"}));
      const failed=producer;producer=undefined;
      if(failed)try{await failed.close();}catch{/* redacted; next drain reconnects */}
    }
    try{
      if(!stopped&&Date.now()-lastReport>=60_000){
        const counts=await serviceEventCounts(pool);
        console.info(JSON.stringify({event:"service.outbox.counts",...counts}));
        lastReport=Date.now();
      }
    }catch{
      console.error(JSON.stringify({event:"service.outbox.counts_failed"}));
    }
  })();
  try{await running;}finally{running=undefined;}
}
const outboxTimer=setInterval(()=>void drain(),2000);
void drain();

worker.on("completed", (job) => {
  console.info(JSON.stringify({ event: "job.completed", queue: FOUNDATION_QUEUE, jobId: job.id }));
});

worker.on("failed", (job, error) => {
  console.error(
    JSON.stringify({
      event: "job.failed",
      queue: FOUNDATION_QUEUE,
      jobId: job?.id,
      error: error.message
    })
  );
});

worker.on("error", (error) => {
  console.error(JSON.stringify({ event: "worker.error", error: error.message }));
});

async function shutdown(): Promise<void> {
  if (stopped) return;
  stopped = true;
  clearInterval(outboxTimer);
  await running;
  if(producer)await producer.close();
  await serviceWorker.close();
  await pool.end();
  await worker.close();
  await telemetry.shutdown();
  process.exit(0);
}

process.on("SIGTERM", () => void shutdown());
process.on("SIGINT", () => void shutdown());
