import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import type { UseCase } from '../../../shared/application/use-case.js';
import type { Order } from '../../domain/entities/order.entity.js';
import {
  DeliveryAddressMissingError,
  OrderNotFoundError,
  OrderTransitionConflictError,
} from '../../domain/errors/order.errors.js';
import { ORDERS_REPOSITORY, type OrdersRepository } from '../../domain/orders.repository.port.js';
import type { AdvanceDeliveryCommand, DeliveryResult } from '../dtos/delivery.dtos.js';
import {
  ORDER_RESERVATIONS,
  type OrderReservationsPort,
} from '../ports/order-reservations.port.js';
import { deliveryResultOf } from '../support/delivery-result.js';
import { isOrderId } from './reconcile-order.use-case.js';

type Outcome = 'DONE' | 'SAME' | 'ADDRESS_MISSING' | 'CONFLICT' | 'NOT_FOUND';

// Marca «preparado» o «entregado» un pedido pagado (D3). El paso se aplica dentro de un solo `modify`,
// que bloquea la fila: dos personas a la vez se ponen en fila y la segunda ve el paso ya marcado.
// Un id que no es uuid no llega al repositorio.
@Injectable()
export class AdvanceDeliveryUseCase implements UseCase<AdvanceDeliveryCommand, DeliveryResult> {
  constructor(
    @Inject(ORDERS_REPOSITORY) private readonly orders: OrdersRepository,
    @Inject(ORDER_RESERVATIONS) private readonly reservations: OrderReservationsPort,
    @Inject(CLOCK) private readonly clock: ClockPort
  ) {}

  async execute(command: AdvanceDeliveryCommand): Promise<DeliveryResult> {
    if (!isOrderId(command.orderId)) throw new OrderNotFoundError();
    const now = this.clock.now();
    const { order, result } = await this.orders.modify(
      command.orderId,
      (current) => this.advance(current, command, now),
      now
    );
    if (result === 'NOT_FOUND') throw new OrderNotFoundError();
    if (result === 'CONFLICT') throw new OrderTransitionConflictError();
    if (result === 'ADDRESS_MISSING') throw new DeliveryAddressMissingError();
    return deliveryResultOf(order, this.reservations);
  }

  private advance(order: Order, command: AdvanceDeliveryCommand, now: Date): Outcome {
    if (command.onlyPaid && order.status !== 'PAID') return 'NOT_FOUND';
    if (command.step === 'PREPARED') return order.markPrepared(command.by, now);
    return order.markDelivered(command.by, now);
  }
}
