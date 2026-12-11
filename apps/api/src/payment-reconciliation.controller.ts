import { Controller, Get, Header, Param, Query, Req, UseGuards } from "@nestjs/common";
import { AuthorizationGuard, type AuthorizedRequest } from "./authorization.guard.js";
import { parseArtistProductId } from "./artist-products.js";
import { parseOrderPage } from "./customer-orders.js";
import { PaymentReconciliationService } from "./payment-reconciliation.js";

@Controller("admin/payment-reconciliation")
@UseGuards(AuthorizationGuard)
export class PaymentReconciliationController {
  constructor(private readonly reconciliation:PaymentReconciliationService) {}

  @Get(":attemptId/events")
  @Header("Cache-Control","no-store")
  history(@Req() req:AuthorizedRequest,@Param("attemptId") attemptId:string,@Query() query:Record<string,unknown>) {
    const {page,pageSize}=parseOrderPage(query);
    return this.reconciliation.history(req.authorizationContext!,parseArtistProductId(attemptId),page,pageSize);
  }

  @Get()
  @Header("Cache-Control","no-store")
  list(@Req() req:AuthorizedRequest,@Query() query:Record<string,unknown>) {
    const {page,pageSize}=parseOrderPage(query);
    return this.reconciliation.list(req.authorizationContext!,page,pageSize);
  }
}
