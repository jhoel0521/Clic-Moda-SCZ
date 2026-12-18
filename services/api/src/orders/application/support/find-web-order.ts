import type { Order } from '../../domain/entities/order.entity.js';
import type { OrdersRepository } from '../../domain/orders.repository.port.js';
import { OrderLinkCode } from '../../domain/value-objects/order-link-code.vo.js';
import { isOrderId } from '../use-cases/reconcile-order.use-case.js';

// Del texto de la dirección (un id o un código de enlace) a un pedido `WEB` (D5). Un texto que no es
// ninguno de los dos, un pedido que no existe y uno de otro origen dan el mismo `null`. No lee reservas.
export async function findWebOrder(orders: OrdersRepository, raw: string): Promise<Order | null> {
  const id = isOrderId(raw) ? raw : await idByLinkCode(orders, raw);
  if (id === null) return null;
  const order = await orders.findById(id);
  return order?.source === 'WEB' ? order : null;
}

async function idByLinkCode(orders: OrdersRepository, raw: string): Promise<string | null> {
  const code = OrderLinkCode.parse(raw);
  return code === null ? null : orders.findIdByLinkCode(code);
}
