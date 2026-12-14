import { Public } from '@nestjs/authentication';
import { Body, Controller, Headers, Post, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import type { PublicOrderResult } from '../../application/dtos/public-order.dtos.js';
import { PlaceWebOrderUseCase } from '../../application/use-cases/place-web-order.use-case.js';
import { createStatusCode } from './orders.dto.js';
import { WebOrderThrottlerGuard } from './web-order-throttler.guard.js';
import {
  type CreateWebOrderDto,
  createWebOrderSchema,
  toPlaceWebOrderCommand,
} from './web-orders.dto.js';

// Pedidos de la tienda (D3, D11): sin sesión y con límite por IP de la clienta (D7). Solo valida la
// forma, llama al caso de uso y traduce el resultado al código HTTP.
@Controller('public/orders')
export class PublicOrdersController {
  constructor(private readonly placeWebOrder: PlaceWebOrderUseCase) {}

  @Public()
  @UseGuards(WebOrderThrottlerGuard)
  @Post()
  async create(
    @Body({ schema: createWebOrderSchema }) body: CreateWebOrderDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Res({ passthrough: true }) res: Response
  ): Promise<PublicOrderResult> {
    const result = await this.placeWebOrder.execute(toPlaceWebOrderCommand(body, idempotencyKey));
    res.status(createStatusCode(result));
    return result.order;
  }
}
