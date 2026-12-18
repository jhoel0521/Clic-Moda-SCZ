import { CurrentUser } from '@nestjs/authentication';
import { Body, Controller, Get, Header, HttpCode, Param, Post, Query } from '@nestjs/common';
import {
  CustomerRoute,
  type CustomerPrincipal,
} from '../../../shared/infrastructure/auth/customer-session.js';
import type {
  AccountOrdersPageResult,
  ClaimOrderResult,
  OrderAccountLinkResult,
} from '../../application/dtos/account-order.dtos.js';
import { ClaimOrderUseCase } from '../../application/use-cases/claim-order.use-case.js';
import { GetOrderAccountLinkUseCase } from '../../application/use-cases/get-order-account-link.use-case.js';
import { ListAccountOrdersUseCase } from '../../application/use-cases/list-account-orders.use-case.js';
import {
  type ClaimOrderBodyDto,
  claimOrderBodySchema,
  type CustomerOrdersQueryDto,
  customerOrdersQuerySchema,
} from './customer-orders.schemas.js';

// Pedidos de la cuenta con sesión (D9, D11). Solo valida la forma y llama al caso de uso; nunca se
// guardan en caché porque son de una persona.
@CustomerRoute()
@Controller('customer/orders')
export class CustomerOrdersController {
  constructor(
    private readonly listAccountOrders: ListAccountOrdersUseCase,
    private readonly claimOrder: ClaimOrderUseCase,
    private readonly getAccountLink: GetOrderAccountLinkUseCase
  ) {}

  @Header('Cache-Control', 'no-store')
  @Get()
  list(
    @Query({ schema: customerOrdersQuerySchema }) query: CustomerOrdersQueryDto,
    @CurrentUser() user: CustomerPrincipal
  ): Promise<AccountOrdersPageResult> {
    return this.listAccountOrders.execute({ accountId: user.id, page: query.page ?? null });
  }

  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  @Post('claim')
  claim(
    @Body({ schema: claimOrderBodySchema }) body: ClaimOrderBodyDto,
    @CurrentUser() user: CustomerPrincipal
  ): Promise<ClaimOrderResult> {
    return this.claimOrder.execute({ accountId: user.id, orderId: body.orderId });
  }

  // ¿Se puede agregar este pedido a mi cuenta? Solo mira (D11).
  @Header('Cache-Control', 'no-store')
  @Get(':id/account-link')
  accountLink(
    @Param('id') id: string,
    @CurrentUser() user: CustomerPrincipal
  ): Promise<OrderAccountLinkResult> {
    return this.getAccountLink.execute({ accountId: user.id, orderId: id });
  }
}
