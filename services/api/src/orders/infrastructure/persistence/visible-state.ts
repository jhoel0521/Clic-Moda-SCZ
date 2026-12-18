import type { Order } from '../../domain/entities/order.entity.js';
import { isLive } from '../../domain/entities/order-refund.js';

// Lo que la clienta ve cambiar en la página de su pedido: estado, paso de entrega, modalidad y el
// número y el estado de cada devolución viva (D3; order-refunds D3). La hora del apartado y el estado
// de cada línea no cuentan: llegan con la lectura de cada 60 s.
export function visibleState(order: Order): string {
  const refunds = order.refunds.filter(isLive).map((refund) => `${refund.no}=${refund.status}`);
  return [order.status, order.deliveryStatus, order.deliveryMode, ...refunds].join(':');
}
