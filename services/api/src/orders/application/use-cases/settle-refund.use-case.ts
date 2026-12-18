import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import type { UseCase } from '../../../shared/application/use-case.js';
import type { Order } from '../../domain/entities/order.entity.js';
import {
  invalidSettleFields,
  type SettleRefundInput,
} from '../../domain/entities/order-refund-settle.js';
import { OrderNotFoundError } from '../../domain/errors/order.errors.js';
import { ORDERS_REPOSITORY, type OrdersRepository } from '../../domain/orders.repository.port.js';
import type { RefundMethod } from '../../domain/value-objects/refund-values.js';
import type { DeliveryResult } from '../dtos/delivery.dtos.js';
import type { SettleRefundCommand } from '../dtos/refund.dtos.js';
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

// Lo que va al dominio. El medio llega como texto: el dominio dice si es uno de los tres.
const inputOf = (command: SettleRefundCommand): SettleRefundInput => ({
  ...{ amountCents: command.amountCents, note: command.note },
  ...{ method: command.method as RefundMethod | null | undefined, key: command.key as string },
});

// Registra que el dinero ya se devolvió (order-refunds D2, D4). En orden: 404 del pedido, 404 del
// número, 422 de la `key` (con lo demás que no vale, en el mismo 422), y después lo que decide el
// dominio: la misma `key` sobre una registrada es 200; otra, una quitada o una corregida con esa
// `key`, 409 `ORDER_REFUND_CONFLICT`; los datos, 422.
@Injectable()
export class SettleRefundUseCase implements UseCase<SettleRefundCommand, DeliveryResult> {
  constructor(
    @Inject(ORDERS_REPOSITORY) private readonly orders: OrdersRepository,
    @Inject(ORDER_RESERVATIONS) private readonly reservations: OrderReservationsPort,
    @Inject(CLOCK) private readonly clock: ClockPort
  ) {}

  async execute(command: SettleRefundCommand): Promise<DeliveryResult> {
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
    command: SettleRefundCommand,
    no: number | null,
    now: Date
  ): 'DONE' | 'SAME' | DeliveryRefusal {
    const refund = refundAt(order.refunds, no);
    if (refund === null) return 'REFUND_NOT_FOUND';
    const input = inputOf(command);
    if (!isRefundKey(command.key)) {
      const fields = ['key', ...invalidSettleFields(refund, input)];
      raiseIfInvalid(refundIssues(fields, 'SETTLE'));
    }
    const outcome = order.settleRefund(refund.no, input, command.by, now);
    return refundResultOf(outcome, 'SETTLE');
  }
}
