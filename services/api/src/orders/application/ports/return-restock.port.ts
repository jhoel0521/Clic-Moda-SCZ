import type { RestockCommandStatus } from '../../domain/restock-state.js';

// Un par que vuelve a Inventario, visto desde el pedido: la línea de un cierre con devolución
// (`refundNo` null) o la de una devolución que aparta pares (order-refunds D3, D5).
export interface RestockRef {
  refundNo: number | null;
  lineNo: number;
}

// El estado del ingreso de cada par que volvió a Inventario (D3, D6), visto desde el pedido. Lo
// implementa `SqlReturnRestock`, que lee la cola de stock sin importar `inventory`.
export interface ReturnRestockPort {
  // Un estado por cada referencia pedida, en el mismo orden: el de su comando de ingreso, o null si no
  // existe. El comando se busca por su clave: `order-return:<orderId>:<lineNo>` sin `refundNo`, y
  // `order-refund:<orderId>:<refundNo>:<lineNo>` con él. `restockState` lo traduce a `APPLIED`,
  // `PENDING` o `FAILED`.
  statusOf(orderId: string, refs: readonly RestockRef[]): Promise<(RestockCommandStatus | null)[]>;
}

export const RETURN_RESTOCK = Symbol('ReturnRestockPort');
