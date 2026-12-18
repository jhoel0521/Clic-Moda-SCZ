import { Public, CurrentUser } from '@nestjs/authentication';
import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Req,
  Res,
  Sse,
  UseGuards,
  type MessageEvent,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type { Observable } from 'rxjs';
import type { PublicOrderView } from '../../application/dtos/public-order.dtos.js';
import { GetPublicOrderUseCase } from '../../application/use-cases/get-public-order.use-case.js';
import { PlaceWebOrderUseCase } from '../../application/use-cases/place-web-order.use-case.js';
import {
  CustomerRoute,
  type CustomerPrincipal,
} from '../../../shared/infrastructure/auth/customer-session.js';
import { LiveOrderGuard, liveStreamOf } from './live-order.guard.js';
import { createStatusCode } from './orders.dto.js';
import { PublicOrderReadThrottlerGuard } from './public-order-read-throttler.guard.js';
import { WebOrderThrottlerGuard } from './web-order-throttler.guard.js';
import {
  type CreateWebOrderDto,
  createWebOrderSchema,
  toPlaceWebOrderCommand,
} from './web-orders.dto.js';

// Quien manda el pedido, si es una clienta con sesión; el personal o nadie dan `null` (D11).
const accountIdOf = (user: CustomerPrincipal | null | undefined): string | null =>
  user?.kind === 'customer' ? user.id : null;

// Pedidos de la tienda (D3, D11): la sesión de clienta es opcional y el límite es por IP o por
// cuenta (D7, D12). Solo valida la forma, llama al caso de uso y traduce el resultado al código HTTP.
@Controller('public/orders')
export class PublicOrdersController {
  constructor(
    private readonly placeWebOrder: PlaceWebOrderUseCase,
    private readonly getPublicOrder: GetPublicOrderUseCase
  ) {}

  @CustomerRoute({ optional: true })
  @UseGuards(WebOrderThrottlerGuard)
  @Post()
  async create(
    @Body({ schema: createWebOrderSchema }) body: CreateWebOrderDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @CurrentUser() user: CustomerPrincipal | null | undefined,
    @Res({ passthrough: true }) res: Response
  ): Promise<PublicOrderView> {
    const command = toPlaceWebOrderCommand(body, idempotencyKey, accountIdOf(user));
    const result = await this.placeWebOrder.execute(command);
    res.status(createStatusCode(result));
    return result.order;
  }

  // La vista pública del pedido para quien tiene su enlace (D5), con sus devoluciones sin las `VOID`
  // (order-refunds D4): nunca se guarda en caché.
  @Public()
  @UseGuards(PublicOrderReadThrottlerGuard)
  @Get(':id')
  async read(
    @Param('id') id: string,
    @Res({ passthrough: true }) res: Response
  ): Promise<PublicOrderView> {
    res.setHeader('Cache-Control', 'no-store');
    return this.getPublicOrder.execute({ orderId: id });
  }

  // Los avisos de un pedido web, por su id o su código de enlace (D4, D5). La búsqueda, el 404 y el 503 los
  // resuelve `LiveOrderGuard` antes de las cabeceras; aquí solo se devuelve el flujo que dejó.
  @Public()
  @UseGuards(PublicOrderReadThrottlerGuard, LiveOrderGuard)
  @Sse(':id/live')
  live(@Req() request: Request): Observable<MessageEvent> {
    return liveStreamOf(request);
  }
}
