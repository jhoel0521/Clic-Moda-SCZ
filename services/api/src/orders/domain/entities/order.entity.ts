import {
  OrderPlaced,
  type OrderEvent,
  type OrderEventFields,
  type ReservationRef,
} from '../events/order-events.js';
import type { CartCode } from '../value-objects/cart-code.vo.js';
import type { DispatchText } from '../value-objects/dispatch-text.vo.js';
import type { OrderLinkCode } from '../value-objects/order-link-code.vo.js';
import type {
  AttentionReason,
  DeliveryMode,
  DeliveryStatus,
  ExpireReason,
  OrderRejectReason,
  OrderSource,
  OrderStatus,
  ProblemKind,
  ReturnReason,
  StepBackFrom,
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
import { reservationsToHold, reservationsToRelease, salesToBlock } from './order-hold.js';
import {
  markDeliveredChange,
  markPreparedChange,
  markSentChange,
  setDeliveryChange,
  type DeliveredResult,
  type DeliveryInput,
  type PreparedResult,
  type SentResult,
  type SetDeliveryResult,
} from './order-delivery.js';
import { stepBackChange, type StepBackResult } from './order-delivery-back.js';
import {
  reportProblemChange,
  solveProblemChange,
  type ProblemInput,
  type ProblemResult,
} from './order-problem.js';
import {
  reconcileOrder,
  reconcileOrderWithoutRead,
  type Change,
  type DeliveryLogEntry,
} from './order-reconcile.js';
import { copyRefund, type OrderRefund, type RefundResult } from './order-refund.js';
import { openRefundChange, type OpenRefundInput } from './order-refund-open.js';
import {
  reopenRefundChange,
  settleRefundChange,
  voidRefundChange,
  type SettleRefundInput,
  type VoidRefundInput,
} from './order-refund-settle.js';
import { returnChange, type ReturnInput, type ReturnResult } from './order-return.js';
import {
  setNoteChange,
  setTrackingChange,
  type NoteResult,
  type TrackingResult,
} from './order-texts.js';

// Lo que devuelve `setDelivery`: el resultado y, con `INVALID`, los campos que no valen.
export interface SetDeliveryOutcome {
  result: SetDeliveryResult['result'];
  fields: string[];
}

// Lo que devuelve `returnOrder`: el resultado y, con `INVALID`, los campos que no valen.
export interface ReturnOutcome {
  result: ReturnResult['result'];
  fields: string[];
}

// Lo que devuelven las acciones sobre una devolución: el resultado y, con `INVALID`, los campos que no
// valen (D2).
export interface RefundOutcome {
  result: RefundResult['result'];
  fields: string[];
}

// Separa el resultado de una función de devolución del cambio que aplica `Order.change`.
const refundOutcome = ({ result, fields, ...change }: RefundResult) => ({
  ...change,
  result: { result, fields },
});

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
  // El paso de entrega es aparte del estado (D1): solo sale de PENDING con el pedido PAID.
  deliveryStatus: DeliveryStatus;
  preparedAt: Date | null;
  preparedBy: string | null;
  deliveredAt: Date | null;
  deliveredBy: string | null;
  // «Salió»: solo a domicilio o por terminal. Los pedidos entregados antes de este paso no lo tienen.
  sentAt: Date | null;
  sentBy: string | null;
  // Dato personal: solo con la modalidad DELIVERY y solo para el personal.
  deliveryAddress: string | null;
  // Datos personales de la entrega, solo para el personal (D7): la ciudad solo con TERMINAL, la cita
  // solo con PICKUP; quien recibe y su teléfono valen en cualquier modalidad.
  deliveryCity: string | null;
  recipientPhone: string | null;
  pickupAt: Date | null;
  // Guía o enlace del viaje y nota del almacén.
  tracking: string | null;
  warehouseNote: string | null;
  // El problema abierto: los cuatro son nulos juntos, y la nota es obligatoria con `OTHER`.
  problemKind: ProblemKind | null;
  problemNote: string | null;
  problemAt: Date | null;
  problemBy: string | null;
  // El cierre con devolución: los cinco van con el paso `RETURNED` y son nulos en los demás.
  returnedAt: Date | null;
  returnedBy: string | null;
  returnReason: ReturnReason | null;
  returnNote: string | null;
  returnedLines: number[] | null;
  cartCode: CartCode | null;
  // Va en la dirección del pedido y nunca cambia (D8).
  linkCode: OrderLinkCode;
  createdBy: string | null;
  lines: OrderLine[];
  // Las devoluciones de dinero, en orden de `no` (D2). Vacía al crear.
  refunds: OrderRefund[];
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
  // Ya generado por quien llama, como los ids.
  linkCode: OrderLinkCode;
  createdBy: string | null;
  lines: NewOrderLine[];
}

export type EventFactory = (fields: OrderEventFields, at: Date) => OrderEvent;

// Lo que decide «Confirmar pago»: terminar, conflicto, o congelar esas reservas (D6).
export type ConfirmStep =
  | { kind: 'DONE' }
  | { kind: 'CONFLICT' }
  | { kind: 'FREEZE'; reservationIds: string[] }
  // Se esperaba otro estado: no se anota el pago ni se abre ningún caso.
  | { kind: 'STATUS_CHANGED'; status: OrderStatus };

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
  const returnedLines = props.returnedLines === null ? null : [...props.returnedLines];
  const lines = props.lines.map((line) => line.copy());
  return { ...props, returnedLines, lines, refunds: props.refunds.map(copyRefund) };
}

// Los datos de la entrega de un pedido nuevo: paso `PENDING` y todo lo demás vacío.
function newDeliveryProps() {
  return {
    ...{ deliveryStatus: 'PENDING' as const, preparedAt: null, preparedBy: null },
    ...{ deliveredAt: null, deliveredBy: null, deliveryAddress: null },
    ...{ sentAt: null, sentBy: null, deliveryCity: null, recipientPhone: null, pickupAt: null },
    ...{ tracking: null, warehouseNote: null, returnedLines: null },
    ...{ problemKind: null, problemNote: null, problemAt: null, problemBy: null },
    ...{ returnedAt: null, returnedBy: null, returnReason: null, returnNote: null },
  };
}

// Entidad: se identifica por su id. Los repositorios la reconstruyen con `restore` y la guardan con
// `snapshot`; los eventos que acumula los publica el repositorio con `pullEvents`.
export class Order {
  private pending: PendingEvent[] = [];
  // Las anotaciones del historial de entrega que el repositorio guarda con el cambio (D2).
  private logged: DeliveryLogEntry[] = [];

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
      ...newDeliveryProps(),
      lines: lines.map((line) => OrderLine.request(line)),
      refunds: [],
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

  // Entrega las anotaciones del historial de entrega acumuladas y vacía la lista. Solo hay una si el
  // cambio fue real: un paso repetido o un dato guardado igual no anota nada (D2).
  pullLog(): DeliveryLogEntry[] {
    const entries = this.logged;
    this.logged = [];
    return entries;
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
    newReservationIds: NewReservationIds,
    expectedStatus?: OrderStatus
  ): ConfirmStep {
    const input = { by, snapshots, now, newReservationIds, expectedStatus };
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

  // Cancelar, después de conciliar (quien llama concilia antes). No lanza (D6). Un CONFIRMING con
  // `SALE_NOT_APPLIED` solo se cancela con las ventas bloqueadas (D4). Con el pago anotado, la
  // devolución `UNUSED` queda a nombre de `by` (D2).
  cancel(
    snapshots: readonly ReservationSnapshot[],
    by: string,
    now: Date,
    salesBlocked = false
  ): 'DONE' | 'CONFLICT' {
    return this.change(now, (props) => cancelChange(props, snapshots, by, now, salesBlocked));
  }

  // Paso de entrega «preparado» (D2). `SAME` y `CONFLICT` no cambian nada ni tocan `updatedAt`.
  markPrepared(by: string, now: Date): PreparedResult['result'] {
    return this.change(now, (props) => markPreparedChange(props, by, now));
  }

  // Paso de entrega «salió» (D1): solo a domicilio o por terminal, desde «preparado».
  markSent(by: string, now: Date): SentResult['result'] {
    return this.change(now, (props) => markSentChange(props, by, now));
  }

  // Paso de entrega «entregado» (D1): desde «preparado» en el recojo, desde «salió» en los otros.
  markDelivered(by: string, now: Date): DeliveredResult['result'] {
    return this.change(now, (props) => markDeliveredChange(props, by, now));
  }

  // Volver un paso (D1): `from` es el paso que se ve y `at` su hora, al milisegundo.
  stepBack(from: StepBackFrom, at: Date, by: string, now: Date): StepBackResult['result'] {
    return this.change(now, (props) => stepBackChange(props, from, at, by, now));
  }

  // Modalidad y datos de la entrega (D1). Con `INVALID`, `fields` nombra lo que no vale.
  setDelivery(input: DeliveryInput, by: string, now: Date): SetDeliveryOutcome {
    return this.change(now, (props) => {
      const { result, fields, ...change } = setDeliveryChange(props, input, by, now);
      return { ...change, result: { result, fields } };
    });
  }

  // La nota del almacén: vale en cualquier estado. Null la borra.
  setNote(note: DispatchText | null, now: Date): NoteResult['result'] {
    return this.change(now, (props) => setNoteChange(props, note));
  }

  // Guía o enlace del viaje: solo con el pedido `PAID` a domicilio o por terminal, `SENT` o `DELIVERED`.
  setTracking(tracking: DispatchText | null, now: Date): TrackingResult['result'] {
    return this.change(now, (props) => setTrackingChange(props, tracking));
  }

  // Abrir un problema (D1): uno distinto reemplaza al anterior; el mismo es `SAME`.
  reportProblem(input: ProblemInput, by: string, now: Date): ProblemResult['result'] {
    return this.change(now, (props) => reportProblemChange(props, input, by, now));
  }

  // Cerrar el problema abierto; sin ninguno es `SAME`.
  solveProblem(by: string, now: Date): ProblemResult['result'] {
    return this.change(now, (props) => solveProblemChange(props, by, now));
  }

  // Cerrar con devolución (D1, D6): publica `order.returned`. Con `INVALID`, `fields` nombra lo que
  // no vale.
  returnOrder(input: ReturnInput, by: string, now: Date): ReturnOutcome {
    return this.change(now, (props) => {
      const { result, fields, ...change } = returnChange(props, input, by, now);
      return { ...change, result: { result, fields } };
    });
  }

  // Abrir una devolución `PAIRS` o `EXTRA` (D2). `no` lo fija la ventana; repetido igual es `SAME`.
  openRefund(input: OpenRefundInput, by: string, now: Date): RefundOutcome {
    return this.change(now, (props) => refundOutcome(openRefundChange(props, input, by, now)));
  }

  // Registrar que el dinero ya se devolvió (D2), con la `key` de la ventana.
  settleRefund(no: number, input: SettleRefundInput, by: string, now: Date): RefundOutcome {
    return this.change(now, (props) =>
      refundOutcome(settleRefundChange(props, no, input, by, now))
    );
  }

  // Corregir un registro o una quita (D2): `at` es la hora que se vio, al milisegundo.
  reopenRefund(no: number, at: Date, by: string, now: Date): RefundOutcome {
    return this.change(now, (props) => refundOutcome(reopenRefundChange(props, no, at, by, now)));
  }

  // Quitar una devolución: no había nada que devolver (D2).
  voidRefund(no: number, input: VoidRefundInput, by: string, now: Date): RefundOutcome {
    return this.change(now, (props) => refundOutcome(voidRefundChange(props, no, input, by, now)));
  }

  // D3: las reservas que hay que congelar en un RESERVED con el pago anotado.
  reservationsToHold(snapshots: readonly ReservationSnapshot[]): string[] {
    return reservationsToHold(this.props, snapshots);
  }

  // D4: las reservas vigentes cuyas ventas hay que bloquear antes de cancelar.
  salesToBlock(): ReservationRef[] {
    return salesToBlock(this.props);
  }

  // D8: las reservas vivas que un pedido cerrado sigue reteniendo.
  reservationsToRelease(
    snapshots: readonly ReservationSnapshot[],
    readAt: Date,
    timeoutSeconds: number
  ): ReservationRef[] {
    return reservationsToRelease(this.props, snapshots, readAt, timeoutSeconds);
  }

  // Corre una función pura sobre una copia del estado, dentro de `touching`.
  private change<T>(now: Date, run: (props: OrderProps) => Change & { result: T }): T {
    return this.touching(now, () => {
      const { result, ...change } = run(copyProps(this.props));
      this.apply(change);
      return result;
    });
  }

  private apply(change: Change): void {
    this.props = change.props;
    this.pending.push(...change.events);
    this.logged.push(...(change.log ?? []));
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

  get deliveryStatus(): DeliveryStatus {
    return this.props.deliveryStatus;
  }

  get preparedAt(): Date | null {
    return this.props.preparedAt;
  }

  get preparedBy(): string | null {
    return this.props.preparedBy;
  }

  get deliveredAt(): Date | null {
    return this.props.deliveredAt;
  }

  get deliveredBy(): string | null {
    return this.props.deliveredBy;
  }

  get sentAt(): Date | null {
    return this.props.sentAt;
  }

  get sentBy(): string | null {
    return this.props.sentBy;
  }

  get deliveryAddress(): string | null {
    return this.props.deliveryAddress;
  }

  get deliveryCity(): string | null {
    return this.props.deliveryCity;
  }

  get recipientPhone(): string | null {
    return this.props.recipientPhone;
  }

  get pickupAt(): Date | null {
    return this.props.pickupAt;
  }

  get tracking(): string | null {
    return this.props.tracking;
  }

  get warehouseNote(): string | null {
    return this.props.warehouseNote;
  }

  get problemKind(): ProblemKind | null {
    return this.props.problemKind;
  }

  get problemNote(): string | null {
    return this.props.problemNote;
  }

  get problemAt(): Date | null {
    return this.props.problemAt;
  }

  get problemBy(): string | null {
    return this.props.problemBy;
  }

  get returnedAt(): Date | null {
    return this.props.returnedAt;
  }

  get returnedBy(): string | null {
    return this.props.returnedBy;
  }

  get returnReason(): ReturnReason | null {
    return this.props.returnReason;
  }

  get returnNote(): string | null {
    return this.props.returnNote;
  }

  get returnedLines(): readonly number[] | null {
    return this.props.returnedLines;
  }

  get cartCode(): CartCode | null {
    return this.props.cartCode;
  }

  get linkCode(): OrderLinkCode {
    return this.props.linkCode;
  }

  get createdBy(): string | null {
    return this.props.createdBy;
  }

  get lines(): readonly OrderLine[] {
    return this.props.lines;
  }

  // Las devoluciones en orden de `no`, como copias: cambiarlas no cambia el pedido.
  get refunds(): readonly OrderRefund[] {
    return this.props.refunds.map(copyRefund);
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
