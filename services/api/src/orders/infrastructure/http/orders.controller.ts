import { CurrentUser } from '@nestjs/authentication';
import { Body, Controller, Get, Headers, HttpCode, Param, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import type { User } from '../../../identity/domain/entities/user.entity.js';
import { Roles } from '../../../identity/infrastructure/http/roles.decorator.js';
import type { OrderResult } from '../../application/dtos/order.dtos.js';
import { CancelOrderUseCase } from '../../application/use-cases/cancel-order.use-case.js';
import { ConfirmPaymentUseCase } from '../../application/use-cases/confirm-payment.use-case.js';
import { DescribeStaffOrderUseCase } from '../../application/use-cases/describe-staff-order.use-case.js';
import { GetOrderUseCase } from '../../application/use-cases/get-order.use-case.js';
import type { ListOrdersResult } from '../../application/dtos/desk.dtos.js';
import { HoldOrderForCollectionUseCase } from '../../application/use-cases/chat-order-holds.use-cases.js';
import { ListOrdersUseCase } from '../../application/use-cases/list-orders.use-case.js';
import { PlaceOrderUseCase } from '../../application/use-cases/place-order.use-case.js';
import { seesAllOrders } from './orders-scope.js';
import {
  confirmPaymentSchema,
  type ConfirmPaymentDto,
  type CreateOrderDto,
  type ListOrdersQueryDto,
  listOrdersQuerySchema,
  createOrderSchema,
  confirmStatusCode,
  createStatusCode,
  type OrderResponseDto,
  toPlaceOrderCommand,
} from './orders.dto.js';

// Rutas de pedidos del personal (D11). Solo valida la forma, llama al caso de uso y traduce el resultado
// al código HTTP; la respuesta del pedido la arma `DescribeStaffOrderUseCase` (D5). Las acciones de la
// entrega viven en `OrderDispatchController`.
@Controller('orders')
export class OrdersController {
  constructor(
    private readonly placeOrder: PlaceOrderUseCase,
    private readonly getOrder: GetOrderUseCase,
    private readonly confirmPayment: ConfirmPaymentUseCase,
    private readonly cancelOrder: CancelOrderUseCase,
    private readonly listOrders: ListOrdersUseCase,
    private readonly holdOrder: HoldOrderForCollectionUseCase,
    private readonly describeOrder: DescribeStaffOrderUseCase
  ) {}

  // La respuesta del personal: el pedido con su contacto, sus líneas descritas y sus estantes (D5).
  private respond(order: OrderResult): Promise<OrderResponseDto> {
    return this.describeOrder.execute({ order });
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
      delivery: query.delivery ?? null,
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
    @Body({ schema: confirmPaymentSchema }) body: ConfirmPaymentDto | undefined,
    @CurrentUser() user: User,
    @Res({ passthrough: true }) res: Response
  ): Promise<OrderResponseDto> {
    const order = await this.confirmPayment.execute({
      ...{ orderId: id, confirmedBy: user.id.value },
      expectedStatus: body?.expectedStatus ?? null,
    });
    res.status(confirmStatusCode(order));
    return this.respond(order);
  }

  // «Comprobante recibido»: alarga las reservas del pedido `RESERVED` y responde como `GET /orders/:id`.
  @Roles('ATENCION', 'GERENTE')
  @HttpCode(200)
  @Post(':id/collection-hold')
  async collectionHold(@Param('id') id: string): Promise<OrderResponseDto> {
    return this.respond(await this.holdOrder.execute({ orderId: id }));
  }

  // Con un pago anotado, la devolución `UNUSED` queda a nombre de quien cancela (order-refunds D4).
  @Roles('ATENCION', 'GERENTE')
  @HttpCode(200)
  @Post(':id/cancel')
  async cancel(@Param('id') id: string, @CurrentUser() user: User): Promise<OrderResponseDto> {
    const order = await this.cancelOrder.execute({ orderId: id, by: user.id.value });
    return this.respond(order);
  }
}
