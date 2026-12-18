import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import type { UseCase } from '../../../shared/application/use-case.js';
import type { Order } from '../../domain/entities/order.entity.js';
import { refundNote } from '../../domain/entities/order-refund.js';
import {
  invalidOpenFields,
  type OpenRefundInput,
} from '../../domain/entities/order-refund-open.js';
import { OrderNotFoundError } from '../../domain/errors/order.errors.js';
import { ORDERS_REPOSITORY, type OrdersRepository } from '../../domain/orders.repository.port.js';
import {
  OPENABLE_REFUND_KINDS,
  type OpenableRefundKind,
} from '../../domain/value-objects/refund-values.js';
import type { DeliveryResult } from '../dtos/delivery.dtos.js';
import type { OpenRefundCommand } from '../dtos/refund.dtos.js';
import {
  ORDER_RESERVATIONS,
  type OrderReservationsPort,
} from '../ports/order-reservations.port.js';
import { raiseIfRefused, type DeliveryRefusal } from '../support/delivery-refusals.js';
import { deliveryResultOf } from '../support/delivery-result.js';
import { raiseIfInvalid } from '../support/dispatch-input.js';
import { refundIssues, refundNoOf, refundResultOf } from '../support/refund-input.js';
import { isOrderId } from './reconcile-order.use-case.js';

const isOpenable = (raw: string | null | undefined): raw is OpenableRefundKind =>
  typeof raw === 'string' && (OPENABLE_REFUND_KINDS as readonly string[]).includes(raw);

// Lo que solo el caso de uso puede revisar: el motivo (`RETURN` y `UNUSED` nacen solos) y el número.
// `input` es null si alguno no vale.
interface Shape {
  readonly input: OpenRefundInput | null;
  readonly fields: string[];
}

function shapeOf(command: OpenRefundCommand): Shape {
  const no = refundNoOf(command.no);
  const fields: string[] = [];
  if (!isOpenable(command.kind)) fields.push('kind');
  if (no === null) fields.push('no');
  if (fields.length > 0) return { input: null, fields };
  const { lines, amountCents, note } = command;
  const kind = command.kind as OpenableRefundKind;
  return { input: { no: no as number, kind, lines, amountCents, note }, fields };
}

// Con la forma rota no se llama al dominio, pero el 422 trae también lo demás que no vale: todos los
// campos juntos. Sin motivo válido, de lo demás solo se puede medir la nota.
function shapeFields(order: Order, command: OpenRefundCommand, fields: string[]): string[] {
  if (!fields.includes('kind')) {
    const { lines, amountCents, note } = command;
    const input = { no: 0, kind: command.kind as OpenableRefundKind, lines, amountCents, note };
    return [...fields, ...invalidOpenFields(order.snapshot(), input)];
  }
  return refundNote(command.note).ok ? fields : [...fields, 'note'];
}

// Anota dinero por devolver: aparta pares (`PAIRS`) o por otro motivo (`EXTRA`) (order-refunds D2,
// D4). En orden: 404 del pedido, 422 de forma, y después lo que decide el dominio (repetida igual es
// 200; otro número, 409 `ORDER_REFUND_CONFLICT`; el pedido que no la admite, 409
// `ORDER_TRANSITION_CONFLICT`; los datos, 422). Solo Atención y Gerente: la ruta lo cuida.
@Injectable()
export class OpenRefundUseCase implements UseCase<OpenRefundCommand, DeliveryResult> {
  constructor(
    @Inject(ORDERS_REPOSITORY) private readonly orders: OrdersRepository,
    @Inject(ORDER_RESERVATIONS) private readonly reservations: OrderReservationsPort,
    @Inject(CLOCK) private readonly clock: ClockPort
  ) {}

  async execute(command: OpenRefundCommand): Promise<DeliveryResult> {
    if (!isOrderId(command.orderId)) throw new OrderNotFoundError();
    const shape = shapeOf(command);
    const now = this.clock.now();
    const apply = (order: Order) => this.apply(order, command, shape, now);
    const { order, result } = await this.orders.modify(command.orderId, apply, now);
    raiseIfRefused(result);
    return deliveryResultOf(order, this.reservations);
  }

  private apply(
    order: Order,
    command: OpenRefundCommand,
    { input, fields }: Shape,
    now: Date
  ): 'DONE' | 'SAME' | DeliveryRefusal {
    if (input === null) raiseIfInvalid(refundIssues(shapeFields(order, command, fields), 'OPEN'));
    const outcome = order.openRefund(input as OpenRefundInput, command.by, now);
    return refundResultOf(outcome, 'OPEN');
  }
}
