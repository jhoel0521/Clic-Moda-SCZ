import { randomUUID } from 'node:crypto';
import type { OrderAccountLinksPort, OrderLinkState } from '../domain/order-account-links.port.js';
import type { OrderSeedSpec } from './order-account-links.contract.js';

interface StoredOrder {
  source: string;
  accountId: string | null;
  phone: string;
}

// Fake del puerto: la prueba siembra pedidos con `seedOrder`; aplica las mismas reglas que el SQL.
export class FakeOrderAccountLinks implements OrderAccountLinksPort {
  private readonly orders = new Map<string, StoredOrder>();
  private phones = 0;

  seedAccount(): string {
    return randomUUID();
  }

  seedOrder(spec: OrderSeedSpec): string {
    const id = randomUUID();
    const phone = spec.phone ?? `+5917000${String(++this.phones).padStart(4, '0')}`;
    this.orders.set(id, { source: spec.source, accountId: spec.accountId ?? null, phone });
    return id;
  }

  accountOf(orderId: string): string | null {
    return this.orders.get(orderId)?.accountId ?? null;
  }

  async link(orderId: string, accountId: string): Promise<boolean> {
    const order = this.orders.get(orderId);
    if (!order || order.source !== 'WEB') return false;
    if (order.accountId !== null && order.accountId !== accountId) return false;
    order.accountId = accountId;
    return true;
  }

  async linkStateOf(orderId: string, accountId: string): Promise<OrderLinkState> {
    const order = this.orders.get(orderId);
    if (order?.source !== 'WEB') return 'NONE';
    if (order.accountId === null) return 'AVAILABLE';
    return order.accountId === accountId ? 'MINE' : 'NONE';
  }

  async linkByPhone(accountId: string, phone: string): Promise<number> {
    const free = [...this.orders.values()].filter(
      (order) => order.source === 'WEB' && order.accountId === null && order.phone === phone
    );
    for (const order of free) order.accountId = accountId;
    return free.length;
  }
}
