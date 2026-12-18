import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import type { UseCase } from '../../../shared/application/use-case.js';
import type { FieldIssue } from '../../../shared/domain/errors/domain.error.js';
import type { Order } from '../../domain/entities/order.entity.js';
import { OrderNotFoundError } from '../../domain/errors/order.errors.js';
import { ORDERS_REPOSITORY, type OrdersRepository } from '../../domain/orders.repository.port.js';
import { NOTE_MAX } from '../../domain/value-objects/dispatch-text.vo.js';
import { PROBLEM_KINDS, type ProblemKind } from '../../domain/value-objects/order-values.js';
import type { DeliveryResult, OrderProblemCommand } from '../dtos/delivery.dtos.js';
import {
  ORDER_RESERVATIONS,
  type OrderReservationsPort,
} from '../ports/order-reservations.port.js';
import { raiseIfRefused, type DeliveryRefusal } from '../support/delivery-refusals.js';
import { deliveryResultOf } from '../support/delivery-result.js';
import { parseText, raiseIfInvalid, type ParsedText } from '../support/dispatch-input.js';
import { isOrderId } from './reconcile-order.use-case.js';

const KIND_MESSAGE = 'El tipo de problema no existe';
const NOTE_MESSAGE = 'Cuenta qué pasó: con «Otro» la nota es obligatoria';

type Report = Extract<OrderProblemCommand, { action: 'REPORT' }>;

// Lo que la validación saca de un reporte: el tipo y la nota limpia, o los campos que no valen.
interface Checked {
  readonly kind: ProblemKind | null;
  readonly note: ParsedText;
  readonly issues: FieldIssue[];
}

const isKind = (raw: string | null | undefined): raw is ProblemKind =>
  typeof raw === 'string' && (PROBLEM_KINDS as readonly string[]).includes(raw);

function check(command: Report): Checked {
  const kind = isKind(command.kind) ? command.kind : null;
  const note = parseText(command.note, 'note', NOTE_MAX);
  const issues = [...note.issues];
  if (kind === null) issues.unshift({ field: 'kind', message: KIND_MESSAGE });
  if (kind === 'OTHER' && note.text === null && note.issues.length === 0) {
    issues.push({ field: 'note', message: NOTE_MESSAGE });
  }
  return { kind, note, issues };
}

// Anota un problema abierto o lo da por resuelto (D1, D5). Un problema abierto frena al pedido: avanzar de
// paso da 409 `DELIVERY_PROBLEM_OPEN`. El mismo tipo con la misma nota, y resolver sin problema, son 200.
@Injectable()
export class OrderProblemUseCase implements UseCase<OrderProblemCommand, DeliveryResult> {
  constructor(
    @Inject(ORDERS_REPOSITORY) private readonly orders: OrdersRepository,
    @Inject(ORDER_RESERVATIONS) private readonly reservations: OrderReservationsPort,
    @Inject(CLOCK) private readonly clock: ClockPort
  ) {}

  async execute(command: OrderProblemCommand): Promise<DeliveryResult> {
    if (!isOrderId(command.orderId)) throw new OrderNotFoundError();
    const checked = command.action === 'REPORT' ? check(command) : null;
    const now = this.clock.now();
    const apply = (order: Order) => this.apply(order, command, checked, now);
    const { order, result } = await this.orders.modify(command.orderId, apply, now);
    raiseIfRefused(result);
    return deliveryResultOf(order, this.reservations);
  }

  private apply(
    order: Order,
    command: OrderProblemCommand,
    checked: Checked | null,
    now: Date
  ): 'DONE' | 'SAME' | DeliveryRefusal {
    if (command.onlyPaid && order.status !== 'PAID') return 'NOT_FOUND';
    if (checked === null) return order.solveProblem(command.by, now);
    raiseIfInvalid(checked.issues);
    const input = { kind: checked.kind as ProblemKind, note: checked.note.text };
    return order.reportProblem(input, command.by, now);
  }
}
