import { CurrentUser } from '@nestjs/authentication';
import { Body, Controller, HttpCode, Param, Post } from '@nestjs/common';
import type { User } from '../../../identity/domain/entities/user.entity.js';
import { Roles } from '../../../identity/infrastructure/http/roles.decorator.js';
import type { DeliveryResult } from '../../application/dtos/delivery.dtos.js';
import { DescribeStaffOrderUseCase } from '../../application/use-cases/describe-staff-order.use-case.js';
import { OpenRefundUseCase } from '../../application/use-cases/open-refund.use-case.js';
import { ReopenRefundUseCase } from '../../application/use-cases/reopen-refund.use-case.js';
import { SettleRefundUseCase } from '../../application/use-cases/settle-refund.use-case.js';
import { VoidRefundUseCase } from '../../application/use-cases/void-refund.use-case.js';
import {
  openRefundSchema,
  reopenRefundSchema,
  settleRefundSchema,
  voidRefundSchema,
  type OpenRefundDto,
  type OrderResponseDto,
  type ReopenRefundDto,
  type SettleRefundDto,
  type VoidRefundDto,
} from './orders.dto.js';

// Las rutas de las devoluciones (order-refunds D4): anotar, registrar, corregir y quitar. Solo Atención y
// Gerente; Despacho recibe 403. Validan solo la forma del cuerpo y pasan `:id` y `:no` tal cual: un id que
// no es uuid es 404 `ORDER_NOT_FOUND` y un `:no` que no es un entero de 1 o más, 404
// `ORDER_REFUND_NOT_FOUND`, siempre después de buscar el pedido. Todas responden 200 con el pedido como lo
// describe `DescribeStaffOrderUseCase`, con lo que su propio cambio guardó.
@Controller('orders')
export class OrderRefundsController {
  constructor(
    private readonly openRefund: OpenRefundUseCase,
    private readonly settleRefund: SettleRefundUseCase,
    private readonly reopenRefund: ReopenRefundUseCase,
    private readonly voidRefund: VoidRefundUseCase,
    private readonly describeOrder: DescribeStaffOrderUseCase
  ) {}

  private respond({ order, dispatch }: DeliveryResult): Promise<OrderResponseDto> {
    return this.describeOrder.execute({ order, dispatch });
  }

  @Roles('ATENCION', 'GERENTE')
  @HttpCode(200)
  @Post(':id/refunds')
  async open(
    @Param('id') id: string,
    @Body({ schema: openRefundSchema }) body: OpenRefundDto,
    @CurrentUser() user: User
  ): Promise<OrderResponseDto> {
    const command = { ...body, orderId: id, by: user.id.value };
    return this.respond(await this.openRefund.execute(command));
  }

  @Roles('ATENCION', 'GERENTE')
  @HttpCode(200)
  @Post(':id/refunds/:no/done')
  async done(
    @Param('id') id: string,
    @Param('no') no: string,
    @Body({ schema: settleRefundSchema }) body: SettleRefundDto,
    @CurrentUser() user: User
  ): Promise<OrderResponseDto> {
    const command = { ...body, orderId: id, no, by: user.id.value };
    return this.respond(await this.settleRefund.execute(command));
  }

  @Roles('ATENCION', 'GERENTE')
  @HttpCode(200)
  @Post(':id/refunds/:no/reopen')
  async reopen(
    @Param('id') id: string,
    @Param('no') no: string,
    @Body({ schema: reopenRefundSchema }) body: ReopenRefundDto,
    @CurrentUser() user: User
  ): Promise<OrderResponseDto> {
    const command = { at: body.at, orderId: id, no, by: user.id.value };
    return this.respond(await this.reopenRefund.execute(command));
  }

  @Roles('ATENCION', 'GERENTE')
  @HttpCode(200)
  @Post(':id/refunds/:no/void')
  async remove(
    @Param('id') id: string,
    @Param('no') no: string,
    @Body({ schema: voidRefundSchema }) body: VoidRefundDto,
    @CurrentUser() user: User
  ): Promise<OrderResponseDto> {
    const command = { note: body.note, key: body.key, orderId: id, no, by: user.id.value };
    return this.respond(await this.voidRefund.execute(command));
  }
}
