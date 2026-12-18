import type { OrderHistoryItem, OrderHistoryReader } from '../domain/order-history.reader.port.js';
import type { InMemoryOrdersStore } from './in-memory-orders-store.js';

const PERSONAL = 'Personal';

// Fake en memoria del lector del historial, sobre el mismo `InMemoryOrdersStore` que el repositorio:
// el pago sale del pedido guardado y cada anotación, de `store.deliveryLog`, cuyo orden hace de `id`.
export class InMemoryOrderHistoryReader implements OrderHistoryReader {
  constructor(private readonly store: InMemoryOrdersStore) {}

  async read(orderId: string): Promise<OrderHistoryItem[]> {
    const entries = this.store.deliveryLog
      .map((entry, index) => ({ entry, id: index + 1 }))
      .filter(({ entry }) => entry.orderId === orderId)
      .map(({ entry, id }) => ({ id, item: this.itemOf(entry) }));
    const paid = this.paymentOf(orderId);
    if (paid) entries.push({ id: 0, item: paid });
    entries.sort((a, b) => b.item.at.getTime() - a.item.at.getTime() || b.id - a.id);
    return entries.map(({ item }) => item);
  }

  private paymentOf(orderId: string): OrderHistoryItem | null {
    const order = this.store.orders.get(orderId);
    if (!order?.paidAt) return null;
    const by = this.nameOf(order.paymentClaimedBy);
    return { kind: 'PAID', detail: null, at: order.paidAt, by };
  }

  private itemOf(entry: InMemoryOrdersStore['deliveryLog'][number]): OrderHistoryItem {
    const { kind, detail, at } = entry;
    return { kind, detail, at, by: this.nameOf(entry.by) };
  }

  private nameOf(staffId: string | null): string {
    return (staffId && this.store.staffNames.get(staffId)) || PERSONAL;
  }
}
