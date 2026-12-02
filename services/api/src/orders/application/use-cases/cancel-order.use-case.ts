import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import type { UseCase } from '../../../shared/application/use-case.js';
import type { Order } from '../../domain/entities/order.entity.js';
import {
  OrderNotFoundError,
  OrderTransitionConflictError,
} from '../../domain/errors/order.errors.js';
import { ORDERS_REPOSITORY, type OrdersRepository } from '../../domain/orders.repository.port.js';
import { toOrderResult, type CancelOrderCommand, type OrderResult } from '../dtos/order.dtos.js';
import {
  ORDER_RESERVATIONS,
  type OrderReservationsPort,
} from '../ports/order-reservations.port.js';
import { ORDER_SETTINGS, type OrderSettings } from '../ports/order-settings.js';
import { isOrderId } from './reconcile-order.use-case.js';

// Cancelar (D6 «Cancelar»): lee las reservas del titular y, en un solo `modify`, concilia y aplica la
// fila de cancelar. Si la lectura lanza, el error sale sin cambiar nada. Un conflicto se lanza después
// de guardar lo conciliado.
@Injectable()
export class CancelOrderUseCase implements UseCase<CancelOrderCommand, OrderResult> {
  constructor(
    @Inject(ORDERS_REPOSITORY) private readonly orders: OrdersRepository,
    @Inject(ORDER_RESERVATIONS) private readonly reservations: OrderReservationsPort,
    @Inject(CLOCK) private readonly clock: ClockPort,
    @Inject(ORDER_SETTINGS) private readonly settings: OrderSettings
  ) {}

  async execute(command: CancelOrderCommand): Promise<OrderResult> {
    const { orderId } = command;
    // Un id que no es uuid no llega a las reservas ni al repositorio (D11).
    if (!isOrderId(orderId)) throw new OrderNotFoundError();
    const readAt = this.clock.now();
    const snapshots = await this.reservations.listByHolder(orderId);
    const { reservingTimeoutSeconds } = this.settings;
    const now = this.clock.now();
    const cancel = (order: Order): 'DONE' | 'CONFLICT' => {
      order.reconcile(snapshots, readAt, now, reservingTimeoutSeconds);
      return order.cancel(snapshots, now);
    };
    const { order, result } = await this.orders.modify(orderId, cancel, now);
    if (result === 'CONFLICT') throw new OrderTransitionConflictError();
    return toOrderResult(order, snapshots);
  }
}
