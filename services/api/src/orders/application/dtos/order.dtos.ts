import type { Order } from '../../domain/entities/order.entity.js';
import { OrderCode } from '../../domain/value-objects/order-code.vo.js';
import type { ReservationSnapshot, SnapshotStatus } from '../../domain/reservation-snapshot.js';
import type {
  AttentionReason,
  DeliveryMode,
  DeliveryStatus,
  ExpireReason,
  LineStatus,
  OrderRejectReason,
  OrderSource,
  OrderStatus,
  ProblemKind,
  ReturnReason,
} from '../../domain/value-objects/order-values.js';
import type { RestockState } from '../../domain/restock-state.js';
import type {
  RefundKind,
  RefundMethod,
  RefundStatus,
} from '../../domain/value-objects/refund-values.js';

export interface PlaceOrderLine {
  readonly variantId: string;
  readonly units: number;
}

// Comando de «crear pedido» (D8). Los textos llegan tal como los mandó quien llama: el caso de uso los
// valida, y un valor inválido responde 422 con su campo.
export interface PlaceOrderCommand {
  readonly source: OrderSource;
  readonly customer: { readonly phone: string; readonly name: string | null };
  readonly cartCode: string | null;
  readonly lines: readonly PlaceOrderLine[] | null;
  readonly deliveryMode: string;
  readonly ref: string | null;
  readonly recipientName: string | null;
  readonly idempotencyKey: string | null;
  readonly createdBy: string | null;
  // La cuenta con sesión que hace un pedido `WEB` (D11); sin cuenta, nulo o ausente. No entra en la huella.
  readonly accountId?: string | null;
  // Espera máxima de esta llamada; la de configuración la acota (D7).
  readonly maxWaitMs?: number;
}

// Comando de «Confirmar pago» (D6). `confirmedBy` es el id de la persona que confirma.
export interface ConfirmPaymentCommand {
  readonly orderId: string;
  readonly confirmedBy: string;
  // El estado que la persona vio (solo `RESERVED`); otro valor da 422 en `expectedStatus`.
  readonly expectedStatus?: string | null;
  // Espera máxima de esta llamada; la de configuración la acota (D7).
  readonly maxWaitMs?: number;
}

// Comando de «Cancelar» (D6). `by` es quien cancela: con el pago anotado, la devolución `UNUSED` queda a
// su nombre (order-refunds D2, D4).
export interface CancelOrderCommand {
  readonly orderId: string;
  readonly by: string;
}

// Consulta de un pedido. Con `onlyPaid` (Despacho), un pedido que no está PAID no existe (D11).
export interface GetOrderQuery {
  readonly orderId: string;
  readonly onlyPaid: boolean;
}

// El problema abierto de un pedido, tal como lo ve el personal (D1).
export interface OrderProblemView {
  readonly kind: ProblemKind;
  readonly note: string | null;
  readonly at: Date;
}

// Una línea de una devolución `PAIRS` (order-refunds D4): los pares que salen y si vuelven a la venta.
export interface RefundLineView {
  readonly lineNo: number;
  readonly units: number;
  readonly restock: boolean;
}

// Una devolución tal como la ve el personal (order-refunds D4): las claves de «Pedido del personal», sin
// `lastKey`, que no sale en ninguna respuesta. Lo que no aplica a su estado es null. Las personas son ids.
export interface RefundView {
  readonly no: number;
  readonly kind: RefundKind;
  readonly status: RefundStatus;
  readonly amountCents: number;
  readonly note: string | null;
  readonly openedAt: Date;
  readonly openedBy: string | null;
  readonly afterDelivery: boolean;
  readonly returnedCents: number | null;
  readonly method: RefundMethod | null;
  readonly doneNote: string | null;
  readonly doneAt: Date | null;
  readonly doneBy: string | null;
  readonly voidNote: string | null;
  readonly voidedAt: Date | null;
  readonly voidedBy: string | null;
  readonly lines: readonly RefundLineView[];
}

// Lo que el pedido guarda solo para el personal (D5): la entrega, las notas, el problema abierto y las
// devoluciones (order-refunds D4), en orden de `no`. Nunca entra en `OrderResult`: `dispatchDataOf` lo arma
// aparte y `order-results-whitelist.spec.ts` lo cuida.
export interface OrderDispatchData {
  readonly recipientName: string | null;
  readonly recipientPhone: string | null;
  readonly deliveryAddress: string | null;
  readonly city: string | null;
  readonly note: string | null;
  readonly tracking: string | null;
  readonly returnNote: string | null;
  readonly problem: OrderProblemView | null;
  readonly refunds: readonly RefundView[];
}

// El contacto de un pedido, solo para las rutas del personal (D7): el teléfono y el nombre de la clienta,
// y lo que el propio pedido guarda para el personal.
export interface OrderContact {
  readonly customerPhone: string;
  readonly customerName: string | null;
  readonly dispatch: OrderDispatchData;
}

// Una línea del resultado. `reservationStatus`, `expiresAt` y `frozenUntil` salen de la lectura de las
// reservas del titular y son nulos si la reserva todavía no tiene fila. `saleFailed` y `salePending`
// son falsos sin fila: la venta fallida y la venta que sigue en camino.
export interface OrderLineResult {
  readonly lineNo: number;
  readonly variantId: string;
  readonly sku: string;
  readonly units: number;
  readonly priceCents: number;
  readonly status: LineStatus;
  readonly reservationStatus: SnapshotStatus | null;
  readonly expiresAt: Date | null;
  readonly frozenUntil: Date | null;
  readonly saleFailed: boolean;
  readonly salePending: boolean;
}

// El pedido tal como lo devuelven los casos de uso: los campos de la respuesta de D11 menos el
// contacto. A propósito lleva a la clienta solo por su id y no lleva teléfono ni nombres (D7). El
// `linkCode` es solo para la vista pública: `toStaffOrderView` lo quita de las respuestas del personal.
export interface OrderResult {
  readonly id: string;
  readonly number: number;
  readonly code: string;
  readonly linkCode: string;
  readonly status: OrderStatus;
  readonly source: OrderSource;
  readonly deliveryMode: DeliveryMode;
  readonly ref: string | null;
  readonly customerId: string;
  readonly createdBy: string | null;
  readonly attempt: number;
  readonly totalCents: number;
  readonly paymentClaimedAt: Date | null;
  readonly paymentClaimedBy: string | null;
  readonly paidAt: Date | null;
  readonly rejectReason: OrderRejectReason | null;
  readonly expireReason: ExpireReason | null;
  readonly attentionReason: AttentionReason | null;
  readonly deliveryStatus: DeliveryStatus;
  readonly preparedAt: Date | null;
  readonly preparedBy: string | null;
  readonly deliveredAt: Date | null;
  readonly deliveredBy: string | null;
  readonly sentAt: Date | null;
  readonly sentBy: string | null;
  readonly returnedAt: Date | null;
  readonly returnedBy: string | null;
  readonly returnReason: ReturnReason | null;
  // Números de línea (desde 1) cuyo par volvió a la venta; vacía si el pedido no se cerró con devolución.
  readonly returnedLines: readonly number[];
  readonly pickupAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly lines: readonly OrderLineResult[];
}

// La ruta necesita saber si fue una repetición para elegir 200 o 201 (D7); que el pedido siga en
// tránsito se lee de `status`.
export interface PlaceOrderResult {
  readonly order: OrderResult;
  readonly replayed: boolean;
}

function lineResults(order: Order, snapshots: readonly ReservationSnapshot[]): OrderLineResult[] {
  return order.lines.map((line) => {
    const row = snapshots.find((snapshot) => snapshot.reservationId === line.reservationId);
    const { lineNo, variantId, sku, units, priceCents, status } = line;
    return {
      ...{ lineNo, variantId, sku, units, priceCents, status },
      ...{ reservationStatus: row?.status ?? null },
      ...{ expiresAt: row?.expiresAt ?? null, frozenUntil: row?.frozenUntil ?? null },
      ...{ saleFailed: row?.saleFailed ?? false, salePending: row?.salePending ?? false },
    };
  });
}

// El código legible sale del número del pedido (D1).
const codeOf = (order: Order): string => OrderCode.fromNumber(order.number as number).toString();

// Arma el resultado con el estado real de las reservas del titular (`listByHolder`).
export function toOrderResult(
  order: Order,
  snapshots: readonly ReservationSnapshot[]
): OrderResult {
  return {
    ...{ id: order.id, number: order.number as number, code: codeOf(order), status: order.status },
    linkCode: order.linkCode.value,
    ...{ source: order.source, deliveryMode: order.deliveryMode, ref: order.ref?.value ?? null },
    ...{ customerId: order.customerId, createdBy: order.createdBy, attempt: order.attempt },
    ...{ totalCents: order.totalCents, paymentClaimedAt: order.paymentClaimedAt },
    ...{ paymentClaimedBy: order.paymentClaimedBy, paidAt: order.paidAt },
    ...{ rejectReason: order.rejectReason, expireReason: order.expireReason },
    ...{ attentionReason: order.attentionReason, deliveryStatus: order.deliveryStatus },
    ...{ preparedAt: order.preparedAt, preparedBy: order.preparedBy },
    ...{ deliveredAt: order.deliveredAt, deliveredBy: order.deliveredBy },
    ...{ sentAt: order.sentAt, sentBy: order.sentBy, pickupAt: order.pickupAt },
    ...{ returnedAt: order.returnedAt, returnedBy: order.returnedBy },
    ...{ returnReason: order.returnReason, returnedLines: [...(order.returnedLines ?? [])] },
    ...{ createdAt: order.createdAt, updatedAt: order.updatedAt },
    lines: lineResults(order, snapshots),
  };
}

// Lo que la descripción de una línea suma a su variante (D9, D11). Una variante sin descripción sale con
// su SKU como nombre y el resto nulo.
export interface DescribedLine {
  readonly productName: string;
  readonly slug: string | null;
  readonly size: string | null;
  readonly color: string | null;
  readonly photo: { readonly id: string; readonly revision: number; readonly alt: string } | null;
}

// Una línea de la respuesta del personal: la del pedido, su descripción, el estante de su variante y sus
// pares apartados en devoluciones `PAIRS` que no son `VOID` (`outUnits`, order-refunds D4).
export type StaffLine = OrderLineResult &
  DescribedLine & { readonly location: string | null; readonly outUnits: number };

// El contacto de la respuesta del personal (D5): la clienta y los datos de entrega.
export interface StaffContact {
  readonly customerPhone: string;
  readonly customerName: string | null;
  readonly recipientName: string | null;
  readonly recipientPhone: string | null;
  readonly deliveryAddress: string | null;
  readonly city: string | null;
}

// Si el par de una línea cerrada con devolución ya volvió a Inventario (D3).
export interface RestockEntry {
  readonly lineNo: number;
  readonly state: RestockState;
}

// Una línea de una devolución en la respuesta del personal: con `state`, si el par ya volvió a Inventario
// (`APPLIED`, `PENDING` o `FAILED`, con las reglas del cierre), o null si no vuelve a la venta.
export type StaffRefundLine = RefundLineView & { readonly state: RestockState | null };

// Una devolución en la respuesta del personal (order-refunds D4).
export type StaffRefund = Omit<RefundView, 'lines'> & {
  readonly lines: readonly StaffRefundLine[];
};

// Lo que `DescribeStaffOrderUseCase` arma (D5). No lleva `linkCode`, que abre la página pública.
export type StaffOrderView = Omit<OrderResult, 'lines' | 'linkCode'> &
  Pick<OrderDispatchData, 'note' | 'tracking' | 'returnNote' | 'problem'> & {
    readonly contact: StaffContact;
    readonly restock: readonly RestockEntry[];
    readonly refunds: readonly StaffRefund[];
    readonly lines: readonly StaffLine[];
  };

// Lo que pide `DescribeStaffOrderUseCase` (D3): el pedido y, si quien llama es una acción, lo que ella misma
// guardó para el personal. Sin `dispatch`, el caso de uso lo lee.
export interface DescribeStaffOrderCommand {
  readonly order: OrderResult;
  readonly dispatch?: OrderDispatchData;
}
