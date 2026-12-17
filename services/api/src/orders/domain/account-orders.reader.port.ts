import type { DeskRowLine } from './order-desk.reader.port.js';
import type { DeliveryMode, DeliveryStatus, OrderStatus } from './value-objects/order-values.js';

// Una fila del historial de una cuenta: el pedido y sus líneas, sin teléfono ni nombres (D11).
export interface AccountOrderRow {
  id: string;
  // El código de enlace del pedido (D8): la lista de la cuenta arma con él la dirección corta.
  linkCode: string;
  number: number;
  status: OrderStatus;
  deliveryMode: DeliveryMode;
  deliveryStatus: DeliveryStatus;
  createdAt: Date;
  // El menor vencimiento de las reservas `ACTIVE` del pedido, o nulo.
  expiresAt: Date | null;
  lines: readonly DeskRowLine[];
}

// Lectura de solo lectura de los pedidos de una cuenta. Lo implementa `SqlAccountOrdersReader`.
export interface AccountOrdersReader {
  // Del más nuevo al más viejo (`createdAt` descendente y después `id`), con el total de la cuenta sin
  // paginar, también cuando la página pasa del final (`rows` vacío). `page` empieza en 1.
  page(
    accountId: string,
    page: number,
    pageSize: number
  ): Promise<{ total: number; rows: AccountOrderRow[] }>;
}

export const ACCOUNT_ORDERS_READER = Symbol('AccountOrdersReader');
