import { CurrentUser } from '@nestjs/authentication';
import { Body, Controller, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import type { User } from '../../../identity/domain/entities/user.entity.js';
import { Roles } from '../../../identity/infrastructure/http/roles.decorator.js';
import type { DeliveryResult, DeliveryStep } from '../../application/dtos/delivery.dtos.js';
import type {
  DispatchBoardResult,
  OrderHistoryResult,
} from '../../application/dtos/dispatch.dtos.js';
import { AdvanceDeliveryUseCase } from '../../application/use-cases/advance-delivery.use-case.js';
import { DescribeStaffOrderUseCase } from '../../application/use-cases/describe-staff-order.use-case.js';
import { GetDispatchBoardUseCase } from '../../application/use-cases/get-dispatch-board.use-case.js';
import { GetOrderHistoryUseCase } from '../../application/use-cases/get-order-history.use-case.js';
import { OrderProblemUseCase } from '../../application/use-cases/order-problem.use-case.js';
import { ReturnOrderUseCase } from '../../application/use-cases/return-order.use-case.js';
import { SetDeliveryUseCase } from '../../application/use-cases/set-delivery.use-case.js';
import { SetOrderTextUseCase } from '../../application/use-cases/set-order-text.use-case.js';
import { StepBackDeliveryUseCase } from '../../application/use-cases/step-back-delivery.use-case.js';
import { seesAllOrders } from './orders-scope.js';
import {
  noteSchema,
  problemSchema,
  returnSchema,
  setDeliverySchema,
  stepBackSchema,
  trackingSchema,
  type NoteDto,
  type OrderResponseDto,
  type ProblemDto,
  type ReturnDto,
  type SetDeliveryDto,
  type StepBackDto,
  type TrackingDto,
} from './orders.dto.js';

// Las rutas del despacho (D5): el tablero, el historial y toda acción de la entrega. Se registra antes que
// `OrdersController` para que `GET /orders/dispatch` no se lea como `GET /orders/:id`. Todas responden con
// el pedido como lo describe `DescribeStaffOrderUseCase`, con lo que su propio cambio guardó.
@Controller('orders')
export class OrderDispatchController {
  constructor(
    private readonly board: GetDispatchBoardUseCase,
    private readonly history: GetOrderHistoryUseCase,
    private readonly advanceDelivery: AdvanceDeliveryUseCase,
    private readonly stepBackDelivery: StepBackDeliveryUseCase,
    private readonly setDelivery: SetDeliveryUseCase,
    private readonly setText: SetOrderTextUseCase,
    private readonly orderProblem: OrderProblemUseCase,
    private readonly returnOrder: ReturnOrderUseCase,
    private readonly describeOrder: DescribeStaffOrderUseCase
  ) {}

  private respond({ order, dispatch }: DeliveryResult): Promise<OrderResponseDto> {
    return this.describeOrder.execute({ order, dispatch });
  }

  private async advance(id: string, step: DeliveryStep, user: User): Promise<OrderResponseDto> {
    const command = { orderId: id, step, by: user.id.value, onlyPaid: !seesAllOrders(user) };
    return this.respond(await this.advanceDelivery.execute(command));
  }

  @Roles('ATENCION', 'GERENTE', 'DESPACHO')
  @Get('dispatch')
  dispatch(): Promise<DispatchBoardResult> {
    return this.board.execute();
  }

  @Roles('ATENCION', 'GERENTE', 'DESPACHO')
  @Get(':id/history')
  readHistory(@Param('id') id: string, @CurrentUser() user: User): Promise<OrderHistoryResult> {
    return this.history.execute({ orderId: id, onlyPaid: !seesAllOrders(user) });
  }

  @Roles('ATENCION', 'GERENTE', 'DESPACHO')
  @HttpCode(200)
  @Post(':id/prepared')
  prepared(@Param('id') id: string, @CurrentUser() user: User): Promise<OrderResponseDto> {
    return this.advance(id, 'PREPARED', user);
  }

  @Roles('ATENCION', 'GERENTE', 'DESPACHO')
  @HttpCode(200)
  @Post(':id/sent')
  sent(@Param('id') id: string, @CurrentUser() user: User): Promise<OrderResponseDto> {
    return this.advance(id, 'SENT', user);
  }

  @Roles('ATENCION', 'GERENTE', 'DESPACHO')
  @HttpCode(200)
  @Post(':id/delivered')
  delivered(@Param('id') id: string, @CurrentUser() user: User): Promise<OrderResponseDto> {
    return this.advance(id, 'DELIVERED', user);
  }

  @Roles('ATENCION', 'GERENTE', 'DESPACHO')
  @HttpCode(200)
  @Post(':id/step-back')
  async stepBack(
    @Param('id') id: string,
    @Body({ schema: stepBackSchema }) body: StepBackDto,
    @CurrentUser() user: User
  ): Promise<OrderResponseDto> {
    const { from, at } = body;
    const command = { orderId: id, from, at, by: user.id.value, onlyPaid: !seesAllOrders(user) };
    return this.respond(await this.stepBackDelivery.execute(command));
  }

  @Roles('ATENCION', 'GERENTE', 'DESPACHO')
  @Put(':id/delivery')
  async delivery(
    @Param('id') id: string,
    @Body({ schema: setDeliverySchema }) body: SetDeliveryDto,
    @CurrentUser() user: User
  ): Promise<OrderResponseDto> {
    // Cada campo va tal cual: ausente no toca el dato y null lo borra.
    const command = { ...body, orderId: id, by: user.id.value, onlyPaid: !seesAllOrders(user) };
    return this.respond(await this.setDelivery.execute(command));
  }

  @Roles('ATENCION', 'GERENTE', 'DESPACHO')
  @Put(':id/note')
  async note(
    @Param('id') id: string,
    @Body({ schema: noteSchema }) body: NoteDto,
    @CurrentUser() user: User
  ): Promise<OrderResponseDto> {
    const command = { orderId: id, field: 'note', text: body.note } as const;
    return this.respond(await this.setText.execute({ ...command, onlyPaid: !seesAllOrders(user) }));
  }

  @Roles('ATENCION', 'GERENTE', 'DESPACHO')
  @Put(':id/tracking')
  async tracking(
    @Param('id') id: string,
    @Body({ schema: trackingSchema }) body: TrackingDto,
    @CurrentUser() user: User
  ): Promise<OrderResponseDto> {
    const command = { orderId: id, field: 'tracking', text: body.tracking } as const;
    return this.respond(await this.setText.execute({ ...command, onlyPaid: !seesAllOrders(user) }));
  }

  @Roles('ATENCION', 'GERENTE', 'DESPACHO')
  @HttpCode(200)
  @Post(':id/problem')
  async problem(
    @Param('id') id: string,
    @Body({ schema: problemSchema }) body: ProblemDto,
    @CurrentUser() user: User
  ): Promise<OrderResponseDto> {
    const { kind, note } = body;
    const base = { orderId: id, by: user.id.value, onlyPaid: !seesAllOrders(user) };
    return this.respond(await this.orderProblem.execute({ ...base, action: 'REPORT', kind, note }));
  }

  @Roles('ATENCION', 'GERENTE', 'DESPACHO')
  @HttpCode(200)
  @Post(':id/problem/solved')
  async solved(@Param('id') id: string, @CurrentUser() user: User): Promise<OrderResponseDto> {
    const base = { orderId: id, by: user.id.value, onlyPaid: !seesAllOrders(user) };
    return this.respond(await this.orderProblem.execute({ ...base, action: 'SOLVE' }));
  }

  // Solo Atención y Gerente (OL «Roles per route»): Despacho recibe 403.
  @Roles('ATENCION', 'GERENTE')
  @HttpCode(200)
  @Post(':id/return')
  async closeWithReturn(
    @Param('id') id: string,
    @Body({ schema: returnSchema }) body: ReturnDto,
    @CurrentUser() user: User
  ): Promise<OrderResponseDto> {
    const command = { ...body, orderId: id, by: user.id.value };
    return this.respond(await this.returnOrder.execute(command));
  }
}
