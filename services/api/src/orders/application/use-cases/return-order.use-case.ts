import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import type { UseCase } from '../../../shared/application/use-case.js';
import type { FieldIssue } from '../../../shared/domain/errors/domain.error.js';
import type { Order } from '../../domain/entities/order.entity.js';
import type { ReturnInput } from '../../domain/entities/order-return.js';
import { OrderNotFoundError } from '../../domain/errors/order.errors.js';
import { ORDERS_REPOSITORY, type OrdersRepository } from '../../domain/orders.repository.port.js';
import { NOTE_MAX } from '../../domain/value-objects/dispatch-text.vo.js';
import { RETURN_REASONS, type ReturnReason } from '../../domain/value-objects/order-values.js';
import type { DeliveryResult, ReturnOrderCommand } from '../dtos/delivery.dtos.js';
import {
  ORDER_RESERVATIONS,
  type OrderReservationsPort,
} from '../ports/order-reservations.port.js';
import { raiseIfRefused, type DeliveryRefusal } from '../support/delivery-refusals.js';
import { deliveryResultOf } from '../support/delivery-result.js';
import { parseText, raiseIfInvalid } from '../support/dispatch-input.js';
import { isOrderId } from './reconcile-order.use-case.js';

const MESSAGES: Readonly<Record<string, string>> = {
  reason: 'El motivo del cierre no existe',
  note: 'Cuenta qué pasó: con «Otro» la nota es obligatoria',
  restockLines: 'Marca solo números de línea del pedido, sin repetir; si ya salió, ninguno',
};

const issueOf = (field: string): FieldIssue => ({ field, message: MESSAGES[field] as string });

// Lo que la forma saca del comando: la entrada del dominio, si todo valió, y los errores que no lanzan todavía.
interface Shape {
  readonly input: ReturnInput | null;
  readonly issues: FieldIssue[];
}

const isReason = (raw: string | null | undefined): raw is ReturnReason =>
  typeof raw === 'string' && (RETURN_REASONS as readonly string[]).includes(raw);

const isLineList = (raw: readonly number[] | null | undefined): raw is readonly number[] =>
  Array.isArray(raw) && raw.every((lineNo) => Number.isInteger(lineNo) && lineNo >= 1);

// Solo la forma: el motivo existe, la nota cabe y las líneas son una lista de enteros desde 1. Que las líneas
// existan, no se repitan y sean posibles con el paso del pedido lo decide el dominio.
function shapeOf(command: ReturnOrderCommand): Shape {
  const note = parseText(command.note, 'note', NOTE_MAX);
  const issues = [...note.issues];
  if (!isReason(command.reason)) issues.unshift(issueOf('reason'));
  if (!isLineList(command.restockLines)) issues.push(issueOf('restockLines'));
  if (issues.length > 0) return { input: null, issues };
  const input = { reason: command.reason as ReturnReason, note: note.text };
  return { input: { ...input, restockLines: command.restockLines as readonly number[] }, issues };
}

// Cierra con devolución un pedido pagado que no se pudo entregar (D1, D5, D6). No mueve dinero: publica
// `order.returned` y el inventario recibe los pares marcados. Solo Atención y Gerente: la ruta lo cuida.
@Injectable()
export class ReturnOrderUseCase implements UseCase<ReturnOrderCommand, DeliveryResult> {
  constructor(
    @Inject(ORDERS_REPOSITORY) private readonly orders: OrdersRepository,
    @Inject(ORDER_RESERVATIONS) private readonly reservations: OrderReservationsPort,
    @Inject(CLOCK) private readonly clock: ClockPort
  ) {}

  async execute(command: ReturnOrderCommand): Promise<DeliveryResult> {
    if (!isOrderId(command.orderId)) throw new OrderNotFoundError();
    const shape = shapeOf(command);
    const now = this.clock.now();
    const apply = (order: Order) => this.apply(order, command.by, shape, now);
    const { order, result } = await this.orders.modify(command.orderId, apply, now);
    raiseIfRefused(result);
    return deliveryResultOf(order, this.reservations);
  }

  private apply(
    order: Order,
    by: string,
    { input, issues }: Shape,
    now: Date
  ): 'DONE' | 'SAME' | DeliveryRefusal {
    raiseIfInvalid(issues);
    const { result, fields } = order.returnOrder(input as ReturnInput, by, now);
    raiseIfInvalid(fields.map(issueOf));
    return result === 'INVALID' ? 'CONFLICT' : result;
  }
}
