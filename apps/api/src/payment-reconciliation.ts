import { Injectable, NotFoundException } from "@nestjs/common";
import { canAccessStaffDomain, type AuthorizationContext } from "@negarin/authz";
import { enforceDecision } from "./authorization.guard.js";
import { PrismaService } from "./prisma.service.js";

@Injectable()
export class PaymentReconciliationService {
  constructor(private readonly db:PrismaService) {}

  async history(context:AuthorizationContext,attemptId:string,page:number,pageSize:number) {
    enforceDecision(canAccessStaffDomain(context,"finance"));
    const attempt=await this.db.paymentAttempt.findFirst({
      where:{id:attemptId,status:"reconciliation_required"},
      select:{id:true}
    });
    if(!attempt)throw new NotFoundException();
    const rows=await this.db.paymentEvent.findMany({
      where:{attemptId},
      orderBy:[{version:"asc"},{createdAt:"asc"}],
      skip:(page-1)*pageSize,
      take:pageSize+1,
      select:{version:true,status:true,reason:true,createdAt:true}
    });
    return {
      attemptId:attempt.id,page,pageSize,hasMore:rows.length>pageSize,
      items:rows.slice(0,pageSize).map(event=>({
        version:event.version,status:event.status,reason:event.reason,createdAt:event.createdAt.toISOString()
      }))
    };
  }

  async list(context:AuthorizationContext,page:number,pageSize:number) {
    enforceDecision(canAccessStaffDomain(context,"finance"));
    const rows=await this.db.paymentAttempt.findMany({
      where:{status:"reconciliation_required"},
      orderBy:[{updatedAt:"asc"},{id:"asc"}],
      skip:(page-1)*pageSize,
      take:pageSize+1,
      select:{
        id:true,orderId:true,provider:true,amountToman:true,status:true,version:true,createdAt:true,updatedAt:true,
        order:{select:{
          status:true,paymentStatus:true,version:true,reservedUntil:true,
          payableQuote:{select:{shippingFeeToman:true,payableToman:true,expiresAt:true}}
        }},
        receipt:{select:{amount:true,unit:true,receivedAt:true}},
        events:{orderBy:{version:"desc"},take:5,select:{version:true,status:true,reason:true,createdAt:true}}
      }
    });
    const items=rows.slice(0,pageSize).map(row=>({
      id:row.id,orderId:row.orderId,provider:row.provider,amountToman:row.amountToman,status:row.status,version:row.version,
      createdAt:row.createdAt.toISOString(),updatedAt:row.updatedAt.toISOString(),
      order:{
        status:row.order.status,paymentStatus:row.order.paymentStatus,version:row.order.version,
        reservedUntil:row.order.reservedUntil.toISOString(),
        quote:row.order.payableQuote?{
          shippingFeeToman:row.order.payableQuote.shippingFeeToman,
          payableToman:row.order.payableQuote.payableToman,
          expiresAt:row.order.payableQuote.expiresAt.toISOString()
        }:null
      },
      receipt:row.receipt?{amount:row.receipt.amount,unit:row.receipt.unit,receivedAt:row.receipt.receivedAt.toISOString()}:null,
      events:row.events.map(event=>({version:event.version,status:event.status,reason:event.reason,createdAt:event.createdAt.toISOString()}))
    }));
    return {page,pageSize,hasMore:rows.length>pageSize,items};
  }
}
