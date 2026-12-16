import type { DeskRowLine } from '../../domain/order-desk.reader.port.js';
import type {
  AttentionReason,
  DeliveryMode,
  DeliveryStatus,
  OrderSource,
  OrderStatus,
} from '../../domain/value-objects/order-values.js';
import type { DescribedLine } from './order.dtos.js';

// Lo que el personal pide a la lista (D10). Los textos llegan tal como los mandó quien llama: el caso de
// uso los valida y un valor inválido responde 422 con su campo.
export interface ListOrdersQuery {
  readonly group: string | null;
  readonly q: string | null;
  // `pending`, `prepared` o `delivered`: solo pedidos `PAID` en ese paso de entrega (D5).
  readonly delivery: string | null;
  readonly page: string | null;
  // Despacho: solo ve pedidos `PAID` y no recibe `webHold`.
  readonly onlyPaid: boolean;
}

// El contacto de la clienta: la lista es una respuesta del personal y lo lleva a propósito.
export interface ListedContact {
  readonly phone: string;
  readonly name: string | null;
  readonly recipientName: string | null;
  // Un dato personal del personal: solo en las rutas del personal.
  readonly deliveryAddress: string | null;
}

export interface ListedOrder {
  readonly id: string;
  readonly number: number;
  readonly code: string;
  readonly status: OrderStatus;
  readonly source: OrderSource;
  readonly totalCents: number;
  readonly deliveryMode: DeliveryMode;
  readonly createdAt: Date;
  readonly expiresAt: Date | null;
  readonly attentionReason: AttentionReason | null;
  readonly paymentClaimedAt: Date | null;
  readonly paidAt: Date | null;
  readonly deliveryStatus: DeliveryStatus;
  readonly contact: ListedContact;
  readonly lines: readonly (DeskRowLine & DescribedLine)[];
}

// Los pares y los pedidos `WEB` sin pago, y el tope global de la web (D4).
export interface WebHoldResult {
  readonly pairs: number;
  readonly orders: number;
  readonly limit: number;
}

export interface ListOrdersResult {
  readonly items: readonly ListedOrder[];
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
  readonly webHold: WebHoldResult | null;
}
