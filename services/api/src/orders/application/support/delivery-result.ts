import type { Order } from '../../domain/entities/order.entity.js';
import type { DeliveryResult } from '../dtos/delivery.dtos.js';
import { toOrderResult } from '../dtos/order.dtos.js';
import type { OrderReservationsPort } from '../ports/order-reservations.port.js';
import { dispatchDataOf } from './dispatch-data.js';

// La respuesta de las acciones de entrega: lee las reservas del titular (así un pedido sin pagar trae
// su vencimiento) y arma el mismo resultado que `GET /orders/:id` (D3), con lo que quedó guardado en
// ESTE mismo cambio.
export async function deliveryResultOf(
  order: Order,
  reservations: OrderReservationsPort
): Promise<DeliveryResult> {
  const snapshots = await reservations.listByHolder(order.id);
  return { order: toOrderResult(order, snapshots), dispatch: dispatchDataOf(order) };
}
