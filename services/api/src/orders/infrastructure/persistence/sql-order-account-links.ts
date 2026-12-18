import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type {
  OrderAccountLinksPort,
  OrderLinkState,
} from '../../domain/order-account-links.port.js';

const UUID_FORMAT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Una sola escritura condicional: enlaza un pedido `WEB` sin cuenta o que ya es de esa cuenta.
const LINK_ONE = `
  UPDATE orders SET account_id = $2
  WHERE id = $1 AND source = 'WEB' AND (account_id IS NULL OR account_id = $2)`;

// Una sola escritura: los pedidos `WEB` sin cuenta de la clienta con ese teléfono.
const LINK_BY_PHONE = `
  UPDATE orders o SET account_id = $1 FROM customers c
  WHERE c.id = o.customer_id AND c.phone = $2 AND o.source = 'WEB' AND o.account_id IS NULL`;

// Una sola lectura: el origen y la cuenta del pedido.
const STATE_OF = 'SELECT source, account_id FROM orders WHERE id = $1';

// Con Postgres, `query` de un `UPDATE` devuelve `[filas, cantidad]`.
type Updated = [unknown, number];

// Enlace de pedidos a cuentas con SQL, sin leer el pedido antes (D11).
@Injectable()
export class SqlOrderAccountLinks implements OrderAccountLinksPort {
  constructor(private readonly dataSource: DataSource) {}

  async link(orderId: string, accountId: string): Promise<boolean> {
    if (!UUID_FORMAT.test(orderId)) return false;
    const [, count]: Updated = await this.dataSource.query(LINK_ONE, [orderId, accountId]);
    return count > 0;
  }

  async linkStateOf(orderId: string, accountId: string): Promise<OrderLinkState> {
    if (!UUID_FORMAT.test(orderId)) return 'NONE';
    const rows: { source: string; account_id: string | null }[] = await this.dataSource.query(
      STATE_OF,
      [orderId]
    );
    const order = rows[0];
    if (order?.source !== 'WEB') return 'NONE';
    if (order.account_id === null) return 'AVAILABLE';
    return order.account_id === accountId ? 'MINE' : 'NONE';
  }

  async linkByPhone(accountId: string, phone: string): Promise<number> {
    const [, count]: Updated = await this.dataSource.query(LINK_BY_PHONE, [accountId, phone]);
    return count;
  }
}
