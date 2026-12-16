import { CurrentUser } from '@nestjs/authentication';
import { Body, Controller, Get, Header, HttpCode, Post, Query } from '@nestjs/common';
import {
  CustomerRoute,
  type CustomerPrincipal,
} from '../../../shared/infrastructure/auth/customer-session.js';
import type {
  AccountOrdersPageResult,
  ClaimOrderResult,
} from '../../application/dtos/account-order.dtos.js';
import { ClaimOrderUseCase } from '../../application/use-cases/claim-order.use-case.js';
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
    private readonly claimOrder: ClaimOrderUseCase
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
}
