import { Controller, Get, Header, Query, Req, UseGuards } from "@nestjs/common";
import { AuthorizationGuard, type AuthorizedRequest } from "./authorization.guard.js";
import { parseOrderPage } from "./customer-orders.js";
import { PaymentReconciliationService } from "./payment-reconciliation.js";

@Controller("admin/payment-reconciliation")
@UseGuards(AuthorizationGuard)
export class PaymentReconciliationController {
  constructor(private readonly reconciliation:PaymentReconciliationService) {}

  @Get()
  @Header("Cache-Control","no-store")
  list(@Req() req:AuthorizedRequest,@Query() query:Record<string,unknown>) {
    const {page,pageSize}=parseOrderPage(query);
    return this.reconciliation.list(req.authorizationContext!,page,pageSize);
  }
}
