import { Queue, Worker, type Job, type Processor } from "bullmq";

export const FOUNDATION_QUEUE = "foundation";

export type FoundationJobData = Readonly<{
  requestedAt: string;
}>;

export function redisConnectionFromUrl(redisUrl: string) {
  const parsed = new URL(redisUrl);

  return {
    host: parsed.hostname,
    port: Number(parsed.port || "6379"),
    username: parsed.username || undefined,
    password: parsed.password || undefined,
    ...(parsed.protocol === "rediss:" ? { tls: {} } : {})
  };
}

export function createFoundationQueue(redisUrl: string): Queue<FoundationJobData> {
  return new Queue<FoundationJobData>(FOUNDATION_QUEUE, {
    connection: redisConnectionFromUrl(redisUrl)
  });
}

const defaultProcessor: Processor<FoundationJobData, unknown, string> = async (job: Job<FoundationJobData>) => ({
  jobId: job.id,
  name: job.name,
  processedAt: new Date().toISOString()
});

export function createFoundationWorker(
  redisUrl: string,
  processor: Processor<FoundationJobData, unknown, string> = defaultProcessor
): Worker<FoundationJobData, unknown, string> {
  return new Worker<FoundationJobData, unknown, string>(FOUNDATION_QUEUE, processor, {
    connection: redisConnectionFromUrl(redisUrl)
  });
}

// The queue carries an opaque pointer, never service content or customer data.
export const SERVICE_EVENT_QUEUE = "service-events-v1";
export const SERVICE_EVENT_JOB = "service-event-v1";
export type ServiceEventJobData = Readonly<{sourceEventId:string}>;
const sourceUuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export function serviceEventJobId(sourceEventId:string):string {
  if(!sourceUuid.test(sourceEventId))throw new Error("invalid-service-event-id");
  return "service-event-"+sourceEventId;
}
export function parseServiceEventJob(job:{id?:string;name:string;data:unknown}):ServiceEventJobData {
  const d=job.data;
  if(job.name!==SERVICE_EVENT_JOB||!d||typeof d!=="object"||Array.isArray(d)||Object.keys(d).length!==1||
    !("sourceEventId" in d)||typeof d.sourceEventId!=="string"||job.id!==serviceEventJobId(d.sourceEventId))
    throw new Error("invalid-service-event-job");
  return {sourceEventId:d.sourceEventId};
}
function serviceRedisConnection(redisUrl:string){
  const u=new URL(redisUrl);
  const db=u.pathname===""||u.pathname==="/"?0:Number(u.pathname.slice(1));
  if(!["redis:","rediss:"].includes(u.protocol)||!u.hostname||
    (u.pathname!==""&&u.pathname!=="/"&&!/^\/(0|[1-9]\d*)$/.test(u.pathname))||
    !Number.isSafeInteger(db)||db<0)throw new Error("invalid-service-redis-url");
  return {...redisConnectionFromUrl(redisUrl),db,connectTimeout:5000};
}
export function createServiceEventQueue(redisUrl:string,queueName=SERVICE_EVENT_QUEUE){
  return new Queue<ServiceEventJobData>(queueName,{
    connection:{...serviceRedisConnection(redisUrl),enableOfflineQueue:false,maxRetriesPerRequest:1,commandTimeout:5000,retryStrategy:(times:number)=>times>3?null:Math.min(times*200,1000)},
    defaultJobOptions:{attempts:1,removeOnComplete:true,removeOnFail:true}
  });
}
export function createServiceEventWorker(redisUrl:string,processor:Processor<ServiceEventJobData,unknown,string>,queueName=SERVICE_EVENT_QUEUE){
  return new Worker<ServiceEventJobData,unknown,string>(queueName,processor,{
    connection:{...serviceRedisConnection(redisUrl),maxRetriesPerRequest:null},
    concurrency:2
  });
}


// Protected operations API uses this bounded Redis inspection to report broker
// availability and queue pressure without exposing job payloads or Redis errors.
export async function inspectServiceEventQueue(redisUrl:string){
  let queue:ReturnType<typeof createServiceEventQueue>|undefined;
  try{
    queue=createServiceEventQueue(redisUrl);
    await queue.waitUntilReady();
    const [counts,workers]=await Promise.all([
      queue.getJobCounts("waiting","active","delayed","failed"),
      queue.getWorkers()
    ]);
    return {available:true as const,workers:workers.length,counts:{
      waiting:counts.waiting??0,
      active:counts.active??0,
      delayed:counts.delayed??0,
      failed:counts.failed??0
    }};
  }catch{
    return {available:false as const,workers:null,counts:null};
  }finally{
    try{await queue?.close();}catch{/* redacted; inspection is best-effort */}
  }
}
