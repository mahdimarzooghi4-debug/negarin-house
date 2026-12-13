import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { canAccessStaffDomain, type AuthorizationContext } from "@negarin/authz";
import { enforceDecision } from "./authorization.guard.js";
import { parseArtistProductId } from "./artist-products.js";
import { parseOrderPage } from "./customer-orders.js";
import { PrismaService } from "./prisma.service.js";
import { loadConfig } from "@negarin/config";
import { inspectServiceEventQueue } from "@negarin/queue";

const states=["pending","processed","dead"] as const;
type State=typeof states[number];
const select={sourceEventId:true,state:true,generation:true,attempts:true,availableAt:true,processedAt:true,failedAt:true,lastFailure:true,
  source:{select:{requestId:true,version:true,action:true,createdAt:true}},
  receipt:{select:{consumer:true,processedAt:true}}} as const;
const auditSelect={id:true,generation:true,actorUserId:true,reason:true,priorFailedAt:true,priorAttempts:true,priorFailure:true,createdAt:true} as const;
function readAccess(context:AuthorizationContext){enforceDecision(canAccessStaffDomain(context,"services"));}
function writeAccess(context:AuthorizationContext){readAccess(context);enforceDecision(canAccessStaffDomain(context,"settings"));}
export function parseOutboxPage(query:Record<string,unknown>){
  const {state,...paging}=query;
  if(state!==undefined&&(typeof state!=="string"||!states.includes(state as State)))throw new BadRequestException();
  return {...parseOrderPage(paging),state:state as State|undefined};
}
export function parseRedriveCommand(body:unknown){
  if(!body||typeof body!=="object"||Array.isArray(body))throw new BadRequestException();
  const b=body as Record<string,unknown>;
  if(Object.keys(b).length!==4||Object.keys(b).some(k=>!["generation","failedAt","idempotencyKey","reason"].includes(k)))throw new BadRequestException();
  if(typeof b.generation!=="number"||!Number.isInteger(b.generation)||b.generation<0||b.generation>=2147483647||
     typeof b.failedAt!=="string"||!Number.isFinite(Date.parse(b.failedAt))||new Date(b.failedAt).toISOString()!==b.failedAt||
     typeof b.idempotencyKey!=="string"||typeof b.reason!=="string"||!b.reason.trim()||b.reason.trim().length>1000||
     /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(b.reason))throw new BadRequestException();
  return {generation:b.generation,failedAt:b.failedAt,idempotencyKey:parseArtistProductId(b.idempotencyKey),reason:b.reason.trim()};
}

@Injectable()
export class ServiceEventOperationsService{
  constructor(private readonly db:PrismaService){}
  async summary(context:AuthorizationContext){
    readAccess(context);
    const rows=await this.db.$queryRawUnsafe<Array<{pending:string;due:string;processed:string;dead:string;oldestDueAt:Date|null;asOf:Date}>>(
      'SELECT COUNT(*) FILTER(WHERE "state"=\'pending\')::text AS pending,'+
      ' COUNT(*) FILTER(WHERE "state"=\'pending\' AND "availableAt"<=CURRENT_TIMESTAMP AT TIME ZONE \'UTC\')::text AS due,'+
      ' COUNT(*) FILTER(WHERE "state"=\'processed\')::text AS processed,'+
      ' COUNT(*) FILTER(WHERE "state"=\'dead\')::text AS dead,'+
      ' MIN("availableAt") FILTER(WHERE "state"=\'pending\' AND "availableAt"<=CURRENT_TIMESTAMP AT TIME ZONE \'UTC\') AS "oldestDueAt",'+
      ' CURRENT_TIMESTAMP AT TIME ZONE \'UTC\' AS "asOf" FROM "service_event_outbox"');
    const result=rows[0]!;
    return {...result,oldestDueAt:result.oldestDueAt?.toISOString()??null,asOf:result.asOf.toISOString(),consumer:"service_event_v1",scope:"internal_processing"};
  }
  async monitoring(context:AuthorizationContext){
    readAccess(context);
    const events=await this.summary(context);
    const broker=await inspectServiceEventQueue(loadConfig().REDIS_URL);
    const alerts:Array<{code:string;severity:"warning"|"critical";source:string;observed:string|null;threshold:string|null}>=[];
    const dead=BigInt(events.dead);
    const due=BigInt(events.due);
    if(dead>0n)alerts.push({code:"service_event_dead_letters",severity:"critical",source:"postgresql",observed:events.dead,threshold:"0"});
    if(!broker.available)alerts.push({code:"redis_unavailable",severity:"critical",source:"redis",observed:null,threshold:"available"});
    else {
      if(broker.workers===0)alerts.push({code:"service_event_worker_missing",severity:"critical",source:"bullmq",observed:"0",threshold:">0"});
      if(broker.counts!.failed>0)alerts.push({code:"queue_failed_jobs",severity:"warning",source:"bullmq",observed:String(broker.counts!.failed),threshold:"0"});
    }
    let overdueSeconds:number|null=null;
    if(due>0n&&events.oldestDueAt){
      overdueSeconds=Math.max(0,Math.floor((Date.parse(events.asOf)-Date.parse(events.oldestDueAt))/1000));
      if(overdueSeconds>=120)alerts.push({code:"service_event_backlog_overdue",severity:"critical",source:"postgresql",observed:String(overdueSeconds),threshold:"120"});
    }
    return {
      status:alerts.length>0?"degraded":"healthy",
      asOf:events.asOf,
      scope:"internal_processing",
      database:"ok",
      redis:broker.available?"ok":"unavailable",
      queue:broker.available?{workers:broker.workers,...broker.counts}:null,
      events:{pending:events.pending,due:events.due,processed:events.processed,dead:events.dead,oldestDueAt:events.oldestDueAt,overdueSeconds},
      alerts
    };
  }

  async list(context:AuthorizationContext,query:ReturnType<typeof parseOutboxPage>){
    readAccess(context);
    const rows=await this.db.serviceEventOutbox.findMany({where:query.state?{state:query.state}:{},select,
      orderBy:[{availableAt:"asc"},{sourceEventId:"asc"}],skip:(query.page-1)*query.pageSize,take:query.pageSize+1});
    return {page:query.page,pageSize:query.pageSize,hasMore:rows.length>query.pageSize,items:rows.slice(0,query.pageSize)};
  }
  async history(context:AuthorizationContext,id:string,page:number,pageSize:number){
    readAccess(context);
    return this.db.$transaction(async tx=>{
      const current=await tx.serviceEventOutbox.findUnique({where:{sourceEventId:id},select});
      if(!current)throw new NotFoundException();
      const rows=await tx.serviceEventRedrive.findMany({where:{sourceEventId:id},select:auditSelect,orderBy:{generation:"desc"},skip:(page-1)*pageSize,take:pageSize+1});
      return {current,page,pageSize,hasMore:rows.length>pageSize,items:rows.slice(0,pageSize)};
    },{isolationLevel:"RepeatableRead"});
  }
  async redrive(context:AuthorizationContext,id:string,command:ReturnType<typeof parseRedriveCommand>){
    writeAccess(context);
    return this.db.$transaction(async tx=>{
      const locked=await tx.$queryRawUnsafe<Array<{sourceEventId:string}>>('SELECT "sourceEventId" FROM "service_event_outbox" WHERE "sourceEventId"=$1::uuid FOR UPDATE',id);
      if(!locked.length)throw new NotFoundException();
      const prior=await tx.serviceEventRedrive.findUnique({where:{sourceEventId_idempotencyKey:{sourceEventId:id,idempotencyKey:command.idempotencyKey}},select:auditSelect});
      if(prior){
        if(prior.actorUserId!==context.userId||prior.generation!==command.generation+1||prior.priorFailedAt.toISOString()!==command.failedAt||prior.reason!==command.reason)throw new ConflictException("redrive-key-reused");
        return {redrive:prior,current:await tx.serviceEventOutbox.findUniqueOrThrow({where:{sourceEventId:id},select})};
      }
      const current=await tx.serviceEventOutbox.findUniqueOrThrow({where:{sourceEventId:id},select});
      if(current.state!=="dead"||current.generation!==command.generation||current.failedAt?.toISOString()!==command.failedAt||current.attempts!==5||current.lastFailure!=="internal_consumer_failed"||current.receipt)
        throw new ConflictException("redrive-state-changed");
      const redrive=await tx.serviceEventRedrive.create({data:{sourceEventId:id,generation:current.generation+1,idempotencyKey:command.idempotencyKey,
        actorUserId:context.userId,reason:command.reason,priorFailedAt:current.failedAt,priorAttempts:current.attempts,priorFailure:current.lastFailure},select:auditSelect});
      const updated=await tx.serviceEventOutbox.findUniqueOrThrow({where:{sourceEventId:id},select});
      if(updated.state!=="pending"||updated.generation!==redrive.generation||updated.attempts!==0)throw new Error("redrive-not-applied");
      return {redrive,current:updated};
    });
  }
}
