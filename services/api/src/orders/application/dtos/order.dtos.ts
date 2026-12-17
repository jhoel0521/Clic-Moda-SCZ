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
} from '../../domain/value-objects/order-values.js';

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

// Comando de «Cancelar» (D6).
export interface CancelOrderCommand {
  readonly orderId: string;
}

// Consulta de un pedido. Con `onlyPaid` (Despacho), un pedido que no está PAID no existe (D11).
export interface GetOrderQuery {
  readonly orderId: string;
  readonly onlyPaid: boolean;
}

// El contacto de un pedido, solo para las rutas del personal (D7): el único resultado con datos
// personales.
export interface OrderContact {
  readonly customerPhone: string;
  readonly customerName: string | null;
  readonly recipientName: string | null;
  // La dirección de entrega es un dato personal: solo viaja en el contacto del personal.
  readonly deliveryAddress: string | null;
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
// `linkCode` es solo para la vista pública: `toOrderResponse` lo quita de las respuestas del personal.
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
