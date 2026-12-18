import {
  DeliveryAddressMissingError,
  DeliveryProblemOpenError,
  OrderNotFoundError,
  OrderRefundConflictError,
  OrderRefundNotFoundError,
  OrderTransitionConflictError,
} from '../../domain/errors/order.errors.js';

// Lo que una acción de entrega o de devolución puede rechazar sin cambiar nada, y el error que le toca
// (D5; order-refunds D4). `NOT_FOUND` es el pedido; `REFUND_NOT_FOUND`, el número de la devolución.
export type DeliveryRefusal =
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'ADDRESS_MISSING'
  | 'PROBLEM_OPEN'
  | 'REFUND_NOT_FOUND'
  | 'REFUND_CONFLICT';

// Lanza el error del rechazo; con cualquier otro resultado (`DONE`, `SAME`) no hace nada.
export function raiseIfRefused(result: string): void {
  if (result === 'NOT_FOUND') throw new OrderNotFoundError();
  if (result === 'CONFLICT') throw new OrderTransitionConflictError();
  if (result === 'ADDRESS_MISSING') throw new DeliveryAddressMissingError();
  if (result === 'PROBLEM_OPEN') throw new DeliveryProblemOpenError();
  if (result === 'REFUND_NOT_FOUND') throw new OrderRefundNotFoundError();
  if (result === 'REFUND_CONFLICT') throw new OrderRefundConflictError();
}
