import { CurrentUser } from '@nestjs/authentication';
import { Body, Controller, Get, Headers, HttpCode, Param, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import type { User } from '../../../identity/domain/entities/user.entity.js';
import { Roles } from '../../../identity/infrastructure/http/roles.decorator.js';
import type { OrderResult } from '../../application/dtos/order.dtos.js';
import { CancelOrderUseCase } from '../../application/use-cases/cancel-order.use-case.js';
import { ConfirmPaymentUseCase } from '../../application/use-cases/confirm-payment.use-case.js';
import { DescribeOrderLinesUseCase } from '../../application/use-cases/describe-order-lines.use-case.js';
import { GetOrderContactUseCase } from '../../application/use-cases/get-order-contact.use-case.js';
import { GetOrderUseCase } from '../../application/use-cases/get-order.use-case.js';
import type { ListOrdersResult } from '../../application/dtos/desk.dtos.js';
import { ListOrdersUseCase } from '../../application/use-cases/list-orders.use-case.js';
import { PlaceOrderUseCase } from '../../application/use-cases/place-order.use-case.js';
import {
  type CreateOrderDto,
  type ListOrdersQueryDto,
  listOrdersQuerySchema,
  createOrderSchema,
  confirmStatusCode,
  createStatusCode,
  type OrderResponseDto,
  toOrderResponse,
  toPlaceOrderCommand,
} from './orders.dto.js';

// Quien no es de Atención ni Gerente (Despacho) solo ve pedidos pagados (D11).
const seesAllOrders = (user: User): boolean =>
  user.roles.some((role) => role.value === 'ATENCION' || role.value === 'GERENTE');

// Rutas de pedidos del personal (D11). Solo valida la forma, llama al caso de uso y traduce el
// resultado al código HTTP; el contacto lo suma `GetOrderContactUseCase` (D7).
@Controller('orders')
export class OrdersController {
  constructor(
    private readonly placeOrder: PlaceOrderUseCase,
    private readonly getOrder: GetOrderUseCase,
    private readonly confirmPayment: ConfirmPaymentUseCase,
    private readonly cancelOrder: CancelOrderUseCase,
    private readonly orderContact: GetOrderContactUseCase,
    private readonly describeLines: DescribeOrderLinesUseCase,
    private readonly listOrders: ListOrdersUseCase
  ) {}

  // La respuesta del personal: el pedido con su contacto y sus líneas descritas (D11).
  private async respond(order: OrderResult): Promise<OrderResponseDto> {
    const contact = await this.orderContact.execute(order.id);
    return toOrderResponse(order, contact, await this.describeLines.execute(order.lines));
  }

  @Roles('ATENCION', 'GERENTE')
  @Post()
  async create(
    @Body({ schema: createOrderSchema }) body: CreateOrderDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @CurrentUser() user: User,
    @Res({ passthrough: true }) res: Response
  ): Promise<OrderResponseDto> {
    const result = await this.placeOrder.execute(
      toPlaceOrderCommand(body, idempotencyKey, user.id.value)
    );
    res.status(createStatusCode(result));
    return this.respond(result.order);
  }

  @Roles('ATENCION', 'GERENTE', 'DESPACHO')
  @Get()
  list(
    @Query({ schema: listOrdersQuerySchema }) query: ListOrdersQueryDto,
    @CurrentUser() user: User
  ): Promise<ListOrdersResult> {
    return this.listOrders.execute({
      ...{ group: query.group ?? null, q: query.q ?? null, page: query.page ?? null },
      onlyPaid: !seesAllOrders(user),
    });
  }

  @Roles('ATENCION', 'GERENTE', 'DESPACHO')
  @Get(':id')
  async read(@Param('id') id: string, @CurrentUser() user: User): Promise<OrderResponseDto> {
    const order = await this.getOrder.execute({ orderId: id, onlyPaid: !seesAllOrders(user) });
    return this.respond(order);
  }

  @Roles('ATENCION', 'GERENTE')
  @Post(':id/confirm-payment')
  async confirm(
    @Param('id') id: string,
    @CurrentUser() user: User,
    @Res({ passthrough: true }) res: Response
  ): Promise<OrderResponseDto> {
    const order = await this.confirmPayment.execute({ orderId: id, confirmedBy: user.id.value });
    res.status(confirmStatusCode(order));
    return this.respond(order);
  }

  @Roles('ATENCION', 'GERENTE')
  @HttpCode(200)
  @Post(':id/cancel')
  async cancel(@Param('id') id: string): Promise<OrderResponseDto> {
    const order = await this.cancelOrder.execute({ orderId: id });
    return this.respond(order);
  }
}
