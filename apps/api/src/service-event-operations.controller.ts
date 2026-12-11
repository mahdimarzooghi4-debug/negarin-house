import { Body, Controller, Get, Header, Param, Post, Query, Req, UseGuards } from "@nestjs/common";
import { AuthorizationGuard, type AuthorizedRequest } from "./authorization.guard.js";
import { parseArtistProductId } from "./artist-products.js";
import { parseOrderPage } from "./customer-orders.js";
import { parseOutboxPage, parseRedriveCommand, ServiceEventOperationsService } from "./service-event-operations.js";

@Controller("admin/service-event-outbox")
@UseGuards(AuthorizationGuard)
export class ServiceEventOperationsController{
  constructor(private readonly operations:ServiceEventOperationsService){}
  @Get("summary") @Header("Cache-Control","no-store")
  summary(@Req() r:AuthorizedRequest){return this.operations.summary(r.authorizationContext!);}
  @Get("monitoring") @Header("Cache-Control","no-store")
  monitoring(@Req() r:AuthorizedRequest){return this.operations.monitoring(r.authorizationContext!);}
  @Get() @Header("Cache-Control","no-store")
  list(@Req() r:AuthorizedRequest,@Query() query:Record<string,unknown>){return this.operations.list(r.authorizationContext!,parseOutboxPage(query));}
  @Get(":id/history") @Header("Cache-Control","no-store")
  history(@Req() r:AuthorizedRequest,@Param("id") id:string,@Query() query:Record<string,unknown>){
    const p=parseOrderPage(query);return this.operations.history(r.authorizationContext!,parseArtistProductId(id),p.page,p.pageSize);
  }
  @Post(":id/redrive") @Header("Cache-Control","no-store")
  redrive(@Req() r:AuthorizedRequest,@Param("id") id:string,@Body() body:unknown){
    return this.operations.redrive(r.authorizationContext!,parseArtistProductId(id),parseRedriveCommand(body));
  }
}
