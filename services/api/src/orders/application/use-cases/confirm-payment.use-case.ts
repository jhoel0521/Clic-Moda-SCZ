import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import type { UseCase } from '../../../shared/application/use-case.js';
import type { ConfirmStep, Order } from '../../domain/entities/order.entity.js';
import {
  OrderNotFoundError,
  OrderStatusChangedError,
  OrderTransitionConflictError,
} from '../../domain/errors/order.errors.js';
import { ORDERS_REPOSITORY, type OrdersRepository } from '../../domain/orders.repository.port.js';
import type { ReservationSnapshot } from '../../domain/reservation-snapshot.js';
import type { OrderStatus } from '../../domain/value-objects/order-values.js';
import { toOrderResult, type ConfirmPaymentCommand, type OrderResult } from '../dtos/order.dtos.js';
import {
  ORDER_RESERVATIONS,
  type OrderReservationsPort,
} from '../ports/order-reservations.port.js';
import { ORDER_SETTINGS, type OrderSettings } from '../ports/order-settings.js';
import { SETTLE_WAITER, type SettleWaiterPort } from '../ports/settle-waiter.port.js';
import { FieldValidationError } from '../../../shared/domain/errors/domain.error.js';
import { isOrderId } from './reconcile-order.use-case.js';

// La lectura del paso 1: las reservas del titular y la hora tomada justo antes de leerlas.
interface HolderRead {
  readonly snapshots: ReservationSnapshot[];
  readonly readAt: Date;
}

const newReservationId = (): string => randomUUID();
const settled = (status: OrderStatus): boolean => status !== 'RESERVING' && status !== 'CONFIRMING';

// Sin estado esperado nada cambia; con `RESERVED` se comprueba tras conciliar; otro valor es 422.
function parseExpectedStatus(value: string | null | undefined): OrderStatus | undefined {
  if (value === undefined || value === null) return undefined;
  if (value === 'RESERVED') return value;
  throw new FieldValidationError([
    { field: 'expectedStatus', message: 'El estado esperado solo puede ser RESERVED' },
  ]);
}

// «Confirmar pago», paso a paso (D6): lee, concilia y anota el pago, congela sin ninguna transacción
// del pedido abierta, guarda otra vez sin volver a leer y espera a que el pedido se asiente (D7).
// Cada paso toma la hora del reloj cuando empieza.
@Injectable()
export class ConfirmPaymentUseCase implements UseCase<ConfirmPaymentCommand, OrderResult> {
  constructor(
    @Inject(ORDERS_REPOSITORY) private readonly orders: OrdersRepository,
    @Inject(ORDER_RESERVATIONS) private readonly reservations: OrderReservationsPort,
    @Inject(SETTLE_WAITER) private readonly waiter: SettleWaiterPort,
    @Inject(CLOCK) private readonly clock: ClockPort,
    @Inject(ORDER_SETTINGS) private readonly settings: OrderSettings
  ) {}

  async execute(command: ConfirmPaymentCommand): Promise<OrderResult> {
    // Un id que no es uuid no llega a las reservas ni al repositorio (D11).
    if (!isOrderId(command.orderId)) throw new OrderNotFoundError();
    const expectedStatus = parseExpectedStatus(command.expectedStatus);
    const read = await this.read(command.orderId);
    let step = await this.claim(command, read, expectedStatus);
    if (step.kind === 'FREEZE') {
      const frozen = await this.freeze(command.orderId, step.reservationIds);
      step = await this.complete(command, read, frozen, step.reservationIds);
    }
    if (step.kind === 'STATUS_CHANGED') throw new OrderStatusChangedError(step.status);
    if (step.kind === 'CONFLICT') throw new OrderTransitionConflictError();
    return this.settle(command);
  }

  // Paso 1: lee las reservas del titular. Si la lectura lanza, el error sale sin cambiar nada.
  private async read(orderId: string): Promise<HolderRead> {
    const readAt = this.clock.now();
    const snapshots = await this.reservations.listByHolder(orderId);
    return { snapshots, readAt };
  }

  // Paso 2: concilia con la lectura y después aplica la fila de «Confirmar pago». Lo conciliado y el
  // pago anotado se guardan también si la fila es un conflicto.
  private async claim(
    command: ConfirmPaymentCommand,
    read: HolderRead,
    expectedStatus?: OrderStatus
  ): Promise<ConfirmStep> {
    const { reservingTimeoutSeconds } = this.settings;
    const { snapshots, readAt } = read;
    const now = this.clock.now();
    const confirm = (order: Order): ConfirmStep => {
      order.reconcile(snapshots, readAt, now, reservingTimeoutSeconds);
      const { confirmedBy } = command;
      return order.confirmPayment(confirmedBy, snapshots, now, newReservationId, expectedStatus);
    };
    const { result } = await this.orders.modify(command.orderId, confirm, now);
    return result;
  }

  // Paso 3: congela las reservas vigentes no vendidas, fuera de toda transacción del pedido.
  private freeze(orderId: string, reservationIds: string[]): Promise<boolean> {
    return this.reservations.freezeAll(orderId, reservationIds, this.clock.now());
  }

  // Paso 4: otro guardado, sin volver a leer, con lo que devolvió el congelamiento.
  private async complete(
    command: ConfirmPaymentCommand,
    read: HolderRead,
    frozen: boolean,
    frozenIds: string[]
  ): Promise<ConfirmStep> {
    const { confirmedBy } = command;
    const now = this.clock.now();
    const complete = (order: Order): ConfirmStep =>
      order.completeConfirmation(
        frozen,
        frozenIds,
        confirmedBy,
        read.snapshots,
        now,
        newReservationId
      );
    const { result } = await this.orders.modify(command.orderId, complete, now);
    return result;
  }

  // Paso 5: espera hasta salir de RESERVING y de CONFIRMING (como mucho `settleWaitMs`), lee las
  // reservas y arma el resultado.
  private async settle(command: ConfirmPaymentCommand): Promise<OrderResult> {
    const { settleWaitMs } = this.settings;
    const wait = Math.min(command.maxWaitMs ?? settleWaitMs, settleWaitMs);
    const waited = await this.waiter.waitUntil(command.orderId, settled, wait);
    const snapshots = await this.reservations.listByHolder(waited.id);
    return toOrderResult(waited, snapshots);
  }
}
