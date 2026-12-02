import { CurrentUser } from '@nestjs/authentication';
import { Body, Controller, Headers, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import type { User } from '../../../identity/domain/entities/user.entity.js';
import { Roles } from '../../../identity/infrastructure/http/roles.decorator.js';
import { GetOrderContactUseCase } from '../../application/use-cases/get-order-contact.use-case.js';
import { PlaceOrderUseCase } from '../../application/use-cases/place-order.use-case.js';
import {
  type CreateOrderDto,
  createOrderSchema,
  createStatusCode,
  type OrderResponseDto,
  toOrderResponse,
  toPlaceOrderCommand,
} from './orders.dto.js';

// Rutas de pedidos del personal (D11). Solo valida la forma, llama al caso de uso y traduce el
// resultado al código HTTP; el contacto lo suma `GetOrderContactUseCase` (D7).
@Controller('orders')
export class OrdersController {
  constructor(
    private readonly placeOrder: PlaceOrderUseCase,
    private readonly orderContact: GetOrderContactUseCase
  ) {}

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
    return toOrderResponse(result.order, await this.orderContact.execute(result.order.id));
  }
}
