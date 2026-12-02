import { OrderPlaced, type OrderEvent, type OrderEventFields } from '../events/order-events.js';
import type { CartCode } from '../value-objects/cart-code.vo.js';
import type {
  AttentionReason,
  DeliveryMode,
  ExpireReason,
  OrderRejectReason,
  OrderSource,
  OrderStatus,
} from '../value-objects/order-values.js';
import type { Ref } from '../value-objects/ref.vo.js';
import type { ReservationSnapshot } from '../reservation-snapshot.js';
import { OrderLine, type NewOrderLine } from './order-line.js';
import { cancelChange } from './order-cancel.js';
import {
  claim,
  completeConfirmationChange,
  confirmPaymentChange,
  startAttemptChange,
  type NewReservationIds,
} from './order-confirm.js';
import { reconcileOrder, reconcileOrderWithoutRead, type Change } from './order-reconcile.js';

// Estado completo del pedido. Las funciones puras de las tareas de conciliación y de las acciones
// reciben una copia y devuelven `{ props, events }`, así no tocan campos privados de `Order`.
export interface OrderProps {
  id: string;
  number: number | null;
  customerId: string;
  source: OrderSource;
  status: OrderStatus;
  statusSince: Date;
  deliveryMode: DeliveryMode;
  ref: Ref | null;
  recipientName: string | null;
  attempt: number;
  paymentClaimedAt: Date | null;
  paymentClaimedBy: string | null;
  paidAt: Date | null;
  rejectReason: OrderRejectReason | null;
  expireReason: ExpireReason | null;
  attentionReason: AttentionReason | null;
  cartCode: CartCode | null;
  createdBy: string | null;
  lines: OrderLine[];
  createdAt: Date;
  updatedAt: Date;
}

// Un evento acumulado: se arma al guardar, cuando el repositorio ya asignó el `number`. Captura el
// estado y el intento del momento en que ocurre, no los de cuando se publica.
export type PendingEvent = (number: number) => OrderEvent;

export interface PlaceOrderInput {
  id: string;
  customerId: string;
  source: OrderSource;
  deliveryMode: DeliveryMode;
  ref: Ref | null;
  recipientName: string | null;
  cartCode: CartCode | null;
  createdBy: string | null;
  lines: NewOrderLine[];
}

export type EventFactory = (fields: OrderEventFields, at: Date) => OrderEvent;

// Lo que decide «Confirmar pago»: terminar, conflicto, o congelar esas reservas (D6).
export type ConfirmStep =
  { kind: 'DONE' } | { kind: 'CONFLICT' } | { kind: 'FREEZE'; reservationIds: string[] };

// Lo que devuelve `reconcile`: las filas leídas de una línea que el pedido no tiene.
export interface ReconcileReport {
  ignored: ReservationSnapshot[];
}

// Acumula un evento con el estado y el intento que tiene `props` en este momento.
export function pendingEvent(props: OrderProps, at: Date, make: EventFactory): PendingEvent {
  const { id: orderId, customerId, attempt, status } = props;
  return (number) => make({ orderId, number, customerId, attempt, status }, at);
}

export function copyProps(props: OrderProps): OrderProps {
  return { ...props, lines: props.lines.map((line) => line.copy()) };
}

// Entidad: se identifica por su id. Los repositorios la reconstruyen con `restore` y la guardan con
// `snapshot`; los eventos que acumula los publica el repositorio con `pullEvents`.
export class Order {
  private pending: PendingEvent[] = [];

  private constructor(private props: OrderProps) {}

  // Crea el pedido `RESERVING`, intento 1, con todas sus líneas `REQUESTED` (D6, fila «Crear»). Los
  // ids los genera quien llama; el `number` lo asigna el repositorio al guardarlo.
  static place(input: PlaceOrderInput, now: Date): Order {
    const props = Order.newProps(input, now);
    const order = new Order(props);
    const lines = props.lines.map(Order.lineRef);
    order.pending.push(pendingEvent(props, now, (f, at) => new OrderPlaced(f, lines, [], at)));
    return order;
  }

  static restore(props: OrderProps): Order {
    return new Order(copyProps(props));
  }

  private static newProps(input: PlaceOrderInput, now: Date): OrderProps {
    const { lines, ...rest } = input;
    return {
      ...rest,
      number: null,
      status: 'RESERVING',
      statusSince: now,
      attempt: 1,
      paymentClaimedAt: null,
      paymentClaimedBy: null,
      paidAt: null,
      rejectReason: null,
      expireReason: null,
      attentionReason: null,
      lines: lines.map((line) => OrderLine.request(line)),
      createdAt: now,
      updatedAt: now,
    };
  }

  private static lineRef(line: OrderLine) {
    const { reservationId, lineNo, variantId, units } = line;
    return { reservationId, lineNo, variantId, units };
  }

  // Lo llama el repositorio al insertar el pedido.
  assignNumber(n: number): void {
    this.props = { ...this.props, number: n };
  }

  // Entrega los eventos acumulados con el `number` actual y vacía la lista.
  pullEvents(): OrderEvent[] {
    if (this.pending.length === 0) return [];
    const { number } = this.props;
    if (number === null)
      throw new Error('El pedido no tiene número: no se pueden armar sus eventos');
    const events = this.pending.map((build) => build(number));
    this.pending = [];
    return events;
  }

  // Reglas de líneas y tabla de conciliación con la lectura de las reservas del titular (D6).
  // `readAt` es la hora de la lectura; `now`, la de aplicarla.
  reconcile(
    snapshots: readonly ReservationSnapshot[],
    readAt: Date,
    now: Date,
    reservingTimeoutSeconds: number
  ): ReconcileReport {
    return this.touching(now, () => {
      const input = { snapshots, readAt, now, reservingTimeoutSeconds };
      const { ignored, ...change } = reconcileOrder(copyProps(this.props), input);
      this.apply(change);
      return { ignored };
    });
  }

  // Solo la regla del plazo de RESERVING, cuando la lectura de reservas falla (D6).
  reconcileWithoutRead(now: Date, reservingTimeoutSeconds: number): void {
    this.touching(now, () => {
      const props = copyProps(this.props);
      this.apply(reconcileOrderWithoutRead(props, now, reservingTimeoutSeconds));
    });
  }

  // Anota el pago si no estaba; nunca se borra.
  claimPayment(by: string, now: Date): void {
    this.change(now, (props) => {
      const change: Change = { props, events: [] };
      claim(change, by, now);
      return { ...change, result: undefined };
    });
  }

  // Paso 2 de «Confirmar pago». Quien llama concilia antes; no lanza (D6).
  confirmPayment(
    by: string,
    snapshots: readonly ReservationSnapshot[],
    now: Date,
    newReservationIds: NewReservationIds
  ): ConfirmStep {
    const input = { by, snapshots, now, newReservationIds };
    return this.change(now, (props) => confirmPaymentChange(props, input));
  }

  // Paso 4 de «Confirmar pago», con lo que devolvió el congelamiento.
  completeConfirmation(
    frozen: boolean,
    frozenIds: readonly string[],
    by: string,
    snapshots: readonly ReservationSnapshot[],
    now: Date,
    newReservationIds: NewReservationIds
  ): ConfirmStep {
    const input = { by, snapshots, now, newReservationIds };
    return this.change(now, (props) => completeConfirmationChange(props, frozen, frozenIds, input));
  }

  // Intento nuevo (pago tardío): `release` con las reservas de antes, ids nuevos y `order.placed`.
  startAttempt(
    snapshots: readonly ReservationSnapshot[],
    now: Date,
    newReservationIds: NewReservationIds
  ): void {
    this.change(now, (props) => {
      const change: Change = { props, events: [] };
      startAttemptChange(change, { snapshots, now, newReservationIds });
      return { ...change, result: undefined };
    });
  }

  // Cancelar, después de conciliar (quien llama concilia antes). No lanza (D6).
  cancel(snapshots: readonly ReservationSnapshot[], now: Date): 'DONE' | 'CONFLICT' {
    return this.change(now, (props) => cancelChange(props, snapshots, now));
  }

  // Corre una función pura sobre una copia del estado, dentro de `touching`.
  private change<T>(now: Date, run: (props: OrderProps) => Change & { result: T }): T {
    return this.touching(now, () => {
      const { result, ...change } = run(copyProps(this.props));
      this.apply(change);
      return result;
    });
  }

  private apply(change: { props: OrderProps; events: PendingEvent[] }): void {
    this.props = change.props;
    this.pending.push(...change.events);
  }

  // Corre `run` y, si cambió algo del pedido, deja `updatedAt = now` (D6 «Métodos de `Order`»).
  private touching<T>(now: Date, run: () => T): T {
    const before = JSON.stringify(this.snapshot());
    const result = run();
    if (JSON.stringify(this.snapshot()) !== before) {
      this.props = { ...this.props, updatedAt: now };
    }
    return result;
  }

  // Copia del estado, para guardarlo o para pasarlo a una función pura.
  snapshot(): OrderProps {
    return copyProps(this.props);
  }

  get id(): string {
    return this.props.id;
  }

  get number(): number | null {
    return this.props.number;
  }

  get customerId(): string {
    return this.props.customerId;
  }

  get source(): OrderSource {
    return this.props.source;
  }

  get status(): OrderStatus {
    return this.props.status;
  }

  get statusSince(): Date {
    return this.props.statusSince;
  }

  get deliveryMode(): DeliveryMode {
    return this.props.deliveryMode;
  }

  get ref(): Ref | null {
    return this.props.ref;
  }

  get recipientName(): string | null {
    return this.props.recipientName;
  }

  get attempt(): number {
    return this.props.attempt;
  }

  get paymentClaimedAt(): Date | null {
    return this.props.paymentClaimedAt;
  }

  get paymentClaimedBy(): string | null {
    return this.props.paymentClaimedBy;
  }

  get paidAt(): Date | null {
    return this.props.paidAt;
  }

  get rejectReason(): OrderRejectReason | null {
    return this.props.rejectReason;
  }

  get expireReason(): ExpireReason | null {
    return this.props.expireReason;
  }

  get attentionReason(): AttentionReason | null {
    return this.props.attentionReason;
  }

  get cartCode(): CartCode | null {
    return this.props.cartCode;
  }

  get createdBy(): string | null {
    return this.props.createdBy;
  }

  get lines(): readonly OrderLine[] {
    return this.props.lines;
  }

  get createdAt(): Date {
    return this.props.createdAt;
  }

  get updatedAt(): Date {
    return this.props.updatedAt;
  }

  get totalCents(): number {
    return this.props.lines.reduce((total, line) => total + line.subtotalCents, 0);
  }
}
