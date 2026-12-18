import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import type { UseCase } from '../../../shared/application/use-case.js';
import type { Order } from '../../domain/entities/order.entity.js';
import { OrderNotFoundError } from '../../domain/errors/order.errors.js';
import { ORDERS_REPOSITORY, type OrdersRepository } from '../../domain/orders.repository.port.js';
import { NOTE_MAX, TRACKING_MAX } from '../../domain/value-objects/dispatch-text.vo.js';
import type { DeliveryResult, SetOrderTextCommand } from '../dtos/delivery.dtos.js';
import {
  ORDER_RESERVATIONS,
  type OrderReservationsPort,
} from '../ports/order-reservations.port.js';
import { raiseIfRefused, type DeliveryRefusal } from '../support/delivery-refusals.js';
import { deliveryResultOf } from '../support/delivery-result.js';
import { parseText, raiseIfInvalid, type ParsedText } from '../support/dispatch-input.js';
import { isOrderId } from './reconcile-order.use-case.js';

const MAX: Readonly<Record<SetOrderTextCommand['field'], number>> = {
  note: NOTE_MAX,
  tracking: TRACKING_MAX,
};

// La nota del almacén y el seguimiento (D5). Dos rutas, una sola lógica: valida fuera de `modify` y
// guarda dentro, con el orden de D5 (404 de Despacho, 422 y 409). Repetir el mismo texto es 200.
@Injectable()
export class SetOrderTextUseCase implements UseCase<SetOrderTextCommand, DeliveryResult> {
  constructor(
    @Inject(ORDERS_REPOSITORY) private readonly orders: OrdersRepository,
    @Inject(ORDER_RESERVATIONS) private readonly reservations: OrderReservationsPort,
    @Inject(CLOCK) private readonly clock: ClockPort
  ) {}

  async execute(command: SetOrderTextCommand): Promise<DeliveryResult> {
    if (!isOrderId(command.orderId)) throw new OrderNotFoundError();
    const checked = parseText(command.text, command.field, MAX[command.field]);
    const now = this.clock.now();
    const apply = (order: Order) => this.apply(order, command, checked, now);
    const { order, result } = await this.orders.modify(command.orderId, apply, now);
    raiseIfRefused(result);
    return deliveryResultOf(order, this.reservations);
  }

  private apply(
    order: Order,
    command: SetOrderTextCommand,
    { text, issues }: ParsedText,
    now: Date
  ): 'DONE' | 'SAME' | DeliveryRefusal {
    if (command.onlyPaid && order.status !== 'PAID') return 'NOT_FOUND';
    raiseIfInvalid(issues);
    return command.field === 'note' ? order.setNote(text, now) : order.setTracking(text, now);
  }
}
