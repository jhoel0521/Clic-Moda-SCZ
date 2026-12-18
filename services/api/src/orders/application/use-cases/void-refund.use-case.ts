import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import type { UseCase } from '../../../shared/application/use-case.js';
import type { Order } from '../../domain/entities/order.entity.js';
import { refundNote } from '../../domain/entities/order-refund.js';
import { OrderNotFoundError } from '../../domain/errors/order.errors.js';
import { ORDERS_REPOSITORY, type OrdersRepository } from '../../domain/orders.repository.port.js';
import type { DeliveryResult } from '../dtos/delivery.dtos.js';
import type { VoidRefundCommand } from '../dtos/refund.dtos.js';
import {
  ORDER_RESERVATIONS,
  type OrderReservationsPort,
} from '../ports/order-reservations.port.js';
import { raiseIfRefused, type DeliveryRefusal } from '../support/delivery-refusals.js';
import { deliveryResultOf } from '../support/delivery-result.js';
import { raiseIfInvalid } from '../support/dispatch-input.js';
import {
  isRefundKey,
  refundAt,
  refundIssues,
  refundNoOf,
  refundResultOf,
} from '../support/refund-input.js';
import { isOrderId } from './reconcile-order.use-case.js';

// Quita una devolución: no había nada que devolver (order-refunds D2, D4). En orden: 404 del pedido,
// 404 del número, 422 de la `key` (con la nota, si tampoco vale, en el mismo 422), y después lo que
// decide el dominio: ya quitada es 200; registrada, o corregida después de quitarla con esta `key`,
// 409 `ORDER_REFUND_CONFLICT`; los pares que ya no pueden volver al pedido, 409
// `ORDER_TRANSITION_CONFLICT`; sin nota, 422.
@Injectable()
export class VoidRefundUseCase implements UseCase<VoidRefundCommand, DeliveryResult> {
  constructor(
    @Inject(ORDERS_REPOSITORY) private readonly orders: OrdersRepository,
    @Inject(ORDER_RESERVATIONS) private readonly reservations: OrderReservationsPort,
    @Inject(CLOCK) private readonly clock: ClockPort
  ) {}

  async execute(command: VoidRefundCommand): Promise<DeliveryResult> {
    if (!isOrderId(command.orderId)) throw new OrderNotFoundError();
    const no = refundNoOf(command.no);
    const now = this.clock.now();
    const apply = (order: Order) => this.apply(order, command, no, now);
    const { order, result } = await this.orders.modify(command.orderId, apply, now);
    raiseIfRefused(result);
    return deliveryResultOf(order, this.reservations);
  }

  private apply(
    order: Order,
    command: VoidRefundCommand,
    no: number | null,
    now: Date
  ): 'DONE' | 'SAME' | DeliveryRefusal {
    const refund = refundAt(order.refunds, no);
    if (refund === null) return 'REFUND_NOT_FOUND';
    if (!isRefundKey(command.key)) {
      const noNote = refundNote(command.note).value === null;
      raiseIfInvalid(refundIssues(noNote ? ['key', 'note'] : ['key'], 'SETTLE'));
    }
    const input = { note: command.note, key: command.key as string };
    const outcome = order.voidRefund(refund.no, input, command.by, now);
    return refundResultOf(outcome, 'SETTLE');
  }
}
