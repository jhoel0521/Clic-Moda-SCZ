import type { Order } from '../../domain/entities/order.entity.js';

// Lo que la clienta ve cambiar en la página de su pedido: estado, paso de entrega y modalidad (D3).
// La hora del apartado y el estado de cada línea no cuentan: llegan con la lectura de cada 60 s.
export function visibleState(order: Order): string {
  return [order.status, order.deliveryStatus, order.deliveryMode].join(':');
}
