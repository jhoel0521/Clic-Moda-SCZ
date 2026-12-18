import type { Order } from '../../domain/entities/order.entity.js';
import type { OrderRefund } from '../../domain/entities/order-refund.js';
import type { OrderDispatchData, OrderProblemView, RefundView } from '../dtos/order.dtos.js';

// El problema abierto del pedido, o null si no tiene (los cuatro datos van nulos juntos).
function problemOf(order: Order): OrderProblemView | null {
  const { problemKind, problemNote, problemAt } = order;
  if (problemKind === null || problemAt === null) return null;
  return { kind: problemKind, note: problemNote, at: problemAt };
}

// Una devolución para el personal, copiada clave por clave: `lastKey` no sale en ninguna respuesta
// (order-refunds D4).
export function refundViewOf(refund: OrderRefund): RefundView {
  const { no, kind, status, amountCents, note, openedAt, openedBy, afterDelivery } = refund;
  const { returnedCents, method, doneNote, doneAt, doneBy } = refund;
  const { voidNote, voidedAt, voidedBy } = refund;
  return {
    ...{ no, kind, status, amountCents, note, openedAt, openedBy, afterDelivery },
    ...{ returnedCents, method, doneNote, doneAt, doneBy, voidNote, voidedAt, voidedBy },
    lines: refund.lines.map(({ lineNo, units, restock }) => ({ lineNo, units, restock })),
  };
}

// Lo que el pedido guarda solo para el personal (D5), con sus devoluciones en orden de `no`. Se arma con el
// pedido que devolvió `modify`, así una acción responde con lo que ella misma guardó y no con lo que otra
// persona guardó un instante después.
export function dispatchDataOf(order: Order): OrderDispatchData {
  return {
    ...{ recipientName: order.recipientName, recipientPhone: order.recipientPhone },
    ...{ deliveryAddress: order.deliveryAddress, city: order.deliveryCity },
    ...{ note: order.warehouseNote, tracking: order.tracking, returnNote: order.returnNote },
    problem: problemOf(order),
    refunds: [...order.refunds].sort((a, b) => a.no - b.no).map(refundViewOf),
  };
}
