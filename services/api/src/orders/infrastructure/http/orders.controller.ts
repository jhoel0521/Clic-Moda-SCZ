import { CurrentUser } from '@nestjs/authentication';
import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import type { User } from '../../../identity/domain/entities/user.entity.js';
import { Roles } from '../../../identity/infrastructure/http/roles.decorator.js';
import type { DeliveryResult, DeliveryStep } from '../../application/dtos/delivery.dtos.js';
import type { OrderResult } from '../../application/dtos/order.dtos.js';
import { AdvanceDeliveryUseCase } from '../../application/use-cases/advance-delivery.use-case.js';
import { CancelOrderUseCase } from '../../application/use-cases/cancel-order.use-case.js';
import { ConfirmPaymentUseCase } from '../../application/use-cases/confirm-payment.use-case.js';
import { DescribeOrderLinesUseCase } from '../../application/use-cases/describe-order-lines.use-case.js';
import { GetOrderContactUseCase } from '../../application/use-cases/get-order-contact.use-case.js';
import { GetOrderUseCase } from '../../application/use-cases/get-order.use-case.js';
import type { ListOrdersResult } from '../../application/dtos/desk.dtos.js';
import { HoldOrderForCollectionUseCase } from '../../application/use-cases/chat-order-holds.use-cases.js';
import { ListOrdersUseCase } from '../../application/use-cases/list-orders.use-case.js';
import { PlaceOrderUseCase } from '../../application/use-cases/place-order.use-case.js';
import { SetDeliveryUseCase } from '../../application/use-cases/set-delivery.use-case.js';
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
  type SetDeliveryDto,
  setDeliverySchema,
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
    private readonly listOrders: ListOrdersUseCase,
    private readonly advanceDelivery: AdvanceDeliveryUseCase,
    private readonly setDelivery: SetDeliveryUseCase,
    private readonly holdOrder: HoldOrderForCollectionUseCase
  ) {}

  // La respuesta del personal: el pedido con su contacto y sus líneas descritas (D11).
  private async respond(order: OrderResult): Promise<OrderResponseDto> {
    const contact = await this.orderContact.execute(order.id);
    return toOrderResponse(order, contact, await this.describeLines.execute(order.lines));
  }

  // La de una acción de entrega: la dirección del contacto es la que quedó en ese mismo cambio, no la
  // que otra persona haya guardado un instante después.
  private async respondDelivery(result: DeliveryResult): Promise<OrderResponseDto> {
    const { order, deliveryAddress } = result;
    const contact = { ...(await this.orderContact.execute(order.id)), deliveryAddress };
    return toOrderResponse(order, contact, await this.describeLines.execute(order.lines));
  }

  private advance(id: string, step: DeliveryStep, user: User): Promise<OrderResponseDto> {
    const command = { orderId: id, step, by: user.id.value, onlyPaid: !seesAllOrders(user) };
    return this.advanceDelivery.execute(command).then((result) => this.respondDelivery(result));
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

  @Roles('ATENCION', 'GERENTE')
  @HttpCode(200)
  @Post(':id/cancel')
  async cancel(@Param('id') id: string): Promise<OrderResponseDto> {
    const order = await this.cancelOrder.execute({ orderId: id });
    return this.respond(order);
  }

  @Roles('ATENCION', 'GERENTE', 'DESPACHO')
  @HttpCode(200)
  @Post(':id/prepared')
  prepared(@Param('id') id: string, @CurrentUser() user: User): Promise<OrderResponseDto> {
    return this.advance(id, 'PREPARED', user);
  }

  @Roles('ATENCION', 'GERENTE', 'DESPACHO')
  @HttpCode(200)
  @Post(':id/delivered')
  delivered(@Param('id') id: string, @CurrentUser() user: User): Promise<OrderResponseDto> {
    return this.advance(id, 'DELIVERED', user);
  }

  @Roles('ATENCION', 'GERENTE', 'DESPACHO')
  @Put(':id/delivery')
  async delivery(
    @Param('id') id: string,
    @Body({ schema: setDeliverySchema }) body: SetDeliveryDto,
    @CurrentUser() user: User
  ): Promise<OrderResponseDto> {
    const { deliveryMode, address } = body;
    const result = await this.setDelivery.execute({
      ...{ orderId: id, deliveryMode: deliveryMode ?? null, address: address ?? null },
      onlyPaid: !seesAllOrders(user),
    });
    return this.respondDelivery(result);
  }
}
