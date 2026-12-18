import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import type { UseCase } from '../../../shared/application/use-case.js';
import type { FieldIssue } from '../../../shared/domain/errors/domain.error.js';
import type { Order } from '../../domain/entities/order.entity.js';
import { OrderNotFoundError } from '../../domain/errors/order.errors.js';
import { ORDERS_REPOSITORY, type OrdersRepository } from '../../domain/orders.repository.port.js';
import { STEP_BACK_FROM, type StepBackFrom } from '../../domain/value-objects/order-values.js';
import type { DeliveryResult, StepBackCommand } from '../dtos/delivery.dtos.js';
import {
  ORDER_RESERVATIONS,
  type OrderReservationsPort,
} from '../ports/order-reservations.port.js';
import { deliveryResultOf } from '../support/delivery-result.js';
import { raiseIfRefused, type DeliveryRefusal } from '../support/delivery-refusals.js';
import { parseInstant, raiseIfInvalid } from '../support/dispatch-input.js';
import { isOrderId } from './reconcile-order.use-case.js';

const FROM_MESSAGE = 'El paso debe ser PREPARED, SENT o DELIVERED';
const AT_MESSAGE = 'Manda la hora del paso, en ISO 8601 con Z o desfase';

// Lo que la validación saca del comando: el paso que se deja y su hora, o los campos que no valen.
interface Checked {
  readonly from: StepBackFrom | null;
  readonly at: Date | null;
  readonly issues: FieldIssue[];
}

const isFrom = (raw: string | null | undefined): raw is StepBackFrom =>
  typeof raw === 'string' && (STEP_BACK_FROM as readonly string[]).includes(raw);

function check(command: StepBackCommand): Checked {
  const from = isFrom(command.from) ? command.from : null;
  const at = parseInstant(command.at);
  const issues: FieldIssue[] = [];
  if (from === null) issues.push({ field: 'from', message: FROM_MESSAGE });
  if (at === null) issues.push({ field: 'at', message: AT_MESSAGE });
  return { from, at, issues };
}

// Vuelve un paso (D1, D5): `from` es el paso que se ve y `at` su hora. Si otra persona ya movió el pedido o
// lo rehízo, no cambia nada y responde 409; ya en el paso anterior, 200. En el orden de D5: 404 de Despacho,
// 422 de forma y 409. Un entregado con un par devuelto después de la entrega responde 409
// `ORDER_REFUND_CONFLICT` (order-refunds D2).
@Injectable()
export class StepBackDeliveryUseCase implements UseCase<StepBackCommand, DeliveryResult> {
  constructor(
    @Inject(ORDERS_REPOSITORY) private readonly orders: OrdersRepository,
    @Inject(ORDER_RESERVATIONS) private readonly reservations: OrderReservationsPort,
    @Inject(CLOCK) private readonly clock: ClockPort
  ) {}

  async execute(command: StepBackCommand): Promise<DeliveryResult> {
    if (!isOrderId(command.orderId)) throw new OrderNotFoundError();
    const checked = check(command);
    const now = this.clock.now();
    const apply = (order: Order) => this.apply(order, command, checked, now);
    const { order, result } = await this.orders.modify(command.orderId, apply, now);
    raiseIfRefused(result);
    return deliveryResultOf(order, this.reservations);
  }

  private apply(
    order: Order,
    command: StepBackCommand,
    { from, at, issues }: Checked,
    now: Date
  ): 'DONE' | 'SAME' | DeliveryRefusal {
    if (command.onlyPaid && order.status !== 'PAID') return 'NOT_FOUND';
    raiseIfInvalid(issues);
    return order.stepBack(from as StepBackFrom, at as Date, command.by, now);
  }
}
