import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import type { UseCase } from '../../../shared/application/use-case.js';
import type { Order } from '../../domain/entities/order.entity.js';
import { OrderNotFoundError } from '../../domain/errors/order.errors.js';
import { ORDERS_REPOSITORY, type OrdersRepository } from '../../domain/orders.repository.port.js';
import type { DeliveryResult } from '../dtos/delivery.dtos.js';
import type { ReopenRefundCommand } from '../dtos/refund.dtos.js';
import {
  ORDER_RESERVATIONS,
  type OrderReservationsPort,
} from '../ports/order-reservations.port.js';
import { raiseIfRefused, type DeliveryRefusal } from '../support/delivery-refusals.js';
import { deliveryResultOf } from '../support/delivery-result.js';
import { parseInstant, raiseIfInvalid } from '../support/dispatch-input.js';
import { refundAt, refundIssues, refundNoOf, refundResultOf } from '../support/refund-input.js';
import { isOrderId } from './reconcile-order.use-case.js';

// Corrige un registro o una quita: la devolución vuelve a `DUE` (order-refunds D2, D4). `at` es la hora
// que se vio, al milisegundo. En orden: 404 del pedido, 404 del número, ya `DUE` es 200 sin mirar `at`
// (D2), 422 de `at`, y después lo que decide el dominio: otra hora o una `PAIRS` quitada, 409
// `ORDER_REFUND_CONFLICT`.
@Injectable()
export class ReopenRefundUseCase implements UseCase<ReopenRefundCommand, DeliveryResult> {
  constructor(
    @Inject(ORDERS_REPOSITORY) private readonly orders: OrdersRepository,
    @Inject(ORDER_RESERVATIONS) private readonly reservations: OrderReservationsPort,
    @Inject(CLOCK) private readonly clock: ClockPort
  ) {}

  async execute(command: ReopenRefundCommand): Promise<DeliveryResult> {
    if (!isOrderId(command.orderId)) throw new OrderNotFoundError();
    const no = refundNoOf(command.no);
    const at = parseInstant(command.at);
    const now = this.clock.now();
    const apply = (order: Order) => this.apply(order, { no, at, by: command.by }, now);
    const { order, result } = await this.orders.modify(command.orderId, apply, now);
    raiseIfRefused(result);
    return deliveryResultOf(order, this.reservations);
  }

  private apply(
    order: Order,
    { no, at, by }: { no: number | null; at: Date | null; by: string },
    now: Date
  ): 'DONE' | 'SAME' | DeliveryRefusal {
    const refund = refundAt(order.refunds, no);
    if (refund === null) return 'REFUND_NOT_FOUND';
    if (refund.status === 'DUE') return 'SAME';
    if (at === null) raiseIfInvalid(refundIssues(['at'], 'SETTLE'));
    const outcome = order.reopenRefund(refund.no, at as Date, by, now);
    return refundResultOf(outcome, 'SETTLE');
  }
}
