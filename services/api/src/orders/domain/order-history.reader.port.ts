import type { DeliveryLogKind } from './value-objects/order-values.js';

// Una línea del historial de entrega tal como la lee el personal (D2). El pago no se anota aparte: el
// lector lo toma de `paid_at` y `payment_claimed_by`, y por eso su `kind` es `PAID`.
export interface OrderHistoryItem {
  kind: 'PAID' | DeliveryLogKind;
  // Los nombres de lo que cambió, el paso que se dejó, o el tipo y la nota; nunca un dato personal.
  detail: string | null;
  at: Date;
  // El nombre de la persona, o «Personal» si ya no existe o no se sabe quién fue.
  by: string;
}

// Lectura de solo lectura del historial de un pedido. Lo implementa `SqlOrderHistoryReader`.
export interface OrderHistoryReader {
  // Del más nuevo al más viejo (`at` descendente y, con la misma hora, la anotación posterior primero;
  // el pago, que es lo primero que pasó, queda al final). Un pedido sin pago ni cambios, o un id que no
  // es un uuid, da una lista vacía.
  read(orderId: string): Promise<OrderHistoryItem[]>;
}

export const ORDER_HISTORY_READER = Symbol('OrderHistoryReader');
