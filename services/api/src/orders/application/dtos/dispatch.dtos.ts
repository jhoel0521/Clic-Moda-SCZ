import type { DispatchAlert } from '../../domain/dispatch-alert.js';
import type { OrderHistoryItem } from '../../domain/order-history.reader.port.js';
import type { DeliveryMode, DeliveryStatus } from '../../domain/value-objects/order-values.js';
import type { DescribedLine, OrderProblemView } from './order.dtos.js';

// La clienta y a dónde va el pedido, como los pide la tarjeta (D5). Sin la dirección de entrega: solo decide
// `missing`. Son datos personales del personal.
export interface DispatchContact {
  readonly name: string | null;
  readonly phone: string;
  readonly recipientName: string | null;
  readonly city: string | null;
}

// Una línea de la tarjeta: lo que el almacén necesita para sacar el par, con su estante (o null).
export type DispatchLine = Pick<DescribedLine, 'productName' | 'size' | 'color' | 'photo'> & {
  readonly sku: string;
  readonly units: number;
  readonly location: string | null;
};

// Un pedido `PAID` por entregar, con todo lo que pide la tarjeta (D5, DB «Each board item…»).
export interface DispatchItem {
  readonly id: string;
  readonly code: string;
  readonly deliveryMode: DeliveryMode;
  readonly deliveryStatus: DeliveryStatus;
  readonly paidAt: Date | null;
  readonly preparedAt: Date | null;
  readonly sentAt: Date | null;
  readonly pickupAt: Date | null;
  readonly note: string | null;
  readonly problem: OrderProblemView | null;
  // `ADDRESS` en un pedido a domicilio sin dirección de entrega; null en los demás.
  readonly missing: 'ADDRESS' | null;
  readonly alert: DispatchAlert | null;
  readonly contact: DispatchContact;
  readonly lines: readonly DispatchLine[];
}

// `GET /orders/dispatch`: la hora del servidor, de la que salen todas las horas relativas, los pedidos por
// urgencia, si hubo más de los que caben y cuántos se entregaron hoy en La Paz.
export interface DispatchBoardResult {
  readonly serverNow: Date;
  readonly items: readonly DispatchItem[];
  readonly truncated: boolean;
  readonly deliveredToday: number;
}

// `GET /orders/:id/history`: del más nuevo al más viejo (D2).
export interface OrderHistoryQuery {
  readonly orderId: string;
  readonly onlyPaid: boolean;
}

export interface OrderHistoryResult {
  readonly items: readonly OrderHistoryItem[];
}
