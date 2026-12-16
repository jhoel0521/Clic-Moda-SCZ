import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import type { UseCase } from '../../../shared/application/use-case.js';
import type { Order } from '../../domain/entities/order.entity.js';
import { ORDERS_REPOSITORY, type OrdersRepository } from '../../domain/orders.repository.port.js';
import type { ReservationSnapshot } from '../../domain/reservation-snapshot.js';
import { toOrderResult, type OrderResult } from '../dtos/order.dtos.js';
import {
  ORDER_RESERVATIONS,
  type OrderReservationsPort,
} from '../ports/order-reservations.port.js';
import { ORDER_SETTINGS, type OrderSettings } from '../ports/order-settings.js';

const UUID_FORMAT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Un id de pedido tiene forma de uuid; con otro texto no se consulta la base.
export const isOrderId = (raw: string | null): raw is string =>
  raw !== null && UUID_FORMAT.test(raw);

// Un aviso de reserva: `orderId` es el `holderRef` del aviso (o nulo) y `reservationId`, la reserva.
export interface ReconcileOrderCommand {
  readonly orderId: string | null;
  readonly reservationId: string | null;
}

// Lo que quien llama registra: el error de lectura (si la lectura falló) y las filas ignoradas.
export interface ReconcileOrderResult {
  readonly order: OrderResult;
  readonly readError: unknown;
  readonly ignored: readonly ReservationSnapshot[];
}

type Read = { ok: true; snapshots: ReservationSnapshot[] } | { ok: false; error: unknown };

// Concilia un pedido con el estado real de sus reservas (D6 «Las reservas avisan; el pedido lee»):
// el contenido del aviso no se usa. No registra nada: quien llama decide.
@Injectable()
export class ReconcileOrderUseCase implements UseCase<
  ReconcileOrderCommand,
  ReconcileOrderResult | null
> {
  constructor(
    @Inject(ORDERS_REPOSITORY) private readonly orders: OrdersRepository,
    @Inject(ORDER_RESERVATIONS) private readonly reservations: OrderReservationsPort,
    @Inject(CLOCK) private readonly clock: ClockPort,
    @Inject(ORDER_SETTINGS) private readonly settings: OrderSettings
  ) {}

  async execute(command: ReconcileOrderCommand): Promise<ReconcileOrderResult | null> {
    const id = await this.find(command);
    if (id === null) return null;
    const readAt = this.clock.now();
    const read = await this.read(id);
    return read.ok ? this.reconcile(id, read.snapshots, readAt) : this.withoutRead(id, read.error);
  }

  // Busca por el titular si es un uuid de un pedido; si no, por la reserva vigente de una línea.
  private async find(command: ReconcileOrderCommand): Promise<string | null> {
    const { orderId, reservationId } = command;
    if (isOrderId(orderId) && (await this.orders.findById(orderId))) return orderId;
    if (reservationId === null) return null;
    return this.orders.findIdByReservationId(reservationId);
  }

  // Lee las reservas del titular fuera de la transacción del pedido.
  private async read(id: string): Promise<Read> {
    try {
      return { ok: true, snapshots: await this.reservations.listByHolder(id) };
    } catch (error) {
      return { ok: false, error };
    }
  }

  private async reconcile(id: string, snapshots: ReservationSnapshot[], readAt: Date) {
    const { reservingTimeoutSeconds } = this.settings;
    const now = this.clock.now();
    const { order, result } = await this.orders.modify(
      id,
      (o: Order) => o.reconcile(snapshots, readAt, now, reservingTimeoutSeconds),
      now
    );
    await this.holdAndRelease(order, snapshots, readAt);
    return { order: toOrderResult(order, snapshots), readError: null, ignored: result.ignored };
  }

  // Con el pedido ya guardado: congela las reservas de un RESERVED con el pago anotado (D3) y pide la
  // liberación de las que un pedido cerrado sigue reteniendo (D8). Un error del puerto sale de aquí.
  private async holdAndRelease(
    order: Order,
    snapshots: readonly ReservationSnapshot[],
    readAt: Date
  ): Promise<void> {
    const { reservingTimeoutSeconds } = this.settings;
    const ids = order.reservationsToHold(snapshots);
    if (ids.length > 0) await this.reservations.freezeAll(order.id, ids, this.clock.now());
    const refs = order.reservationsToRelease(snapshots, readAt, reservingTimeoutSeconds);
    if (refs.length > 0) await this.reservations.releaseAll(order.id, refs, this.clock.now());
  }

  // Si la lectura falla, solo la regla del plazo de RESERVING, y devuelve el error.
  private async withoutRead(id: string, readError: unknown): Promise<ReconcileOrderResult> {
    const { reservingTimeoutSeconds } = this.settings;
    const now = this.clock.now();
    const { order } = await this.orders.modify(
      id,
      (o: Order) => o.reconcileWithoutRead(now, reservingTimeoutSeconds),
      now
    );
    return { order: toOrderResult(order, []), readError, ignored: [] };
  }
}
