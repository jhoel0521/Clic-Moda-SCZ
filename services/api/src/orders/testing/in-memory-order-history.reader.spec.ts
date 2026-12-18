import { randomUUID } from 'node:crypto';
import { InMemoryOrderHistoryReader } from './in-memory-order-history.reader.js';
import { InMemoryOrdersStore } from './in-memory-orders-store.js';
import { orderIn } from './order-builders.js';
import {
  orderHistoryReaderContract,
  type HistoryReaderWorld,
} from './order-history.reader.contract.js';

function world(): HistoryReaderWorld {
  const store = new InMemoryOrdersStore();
  const save = (options: Parameters<typeof orderIn>[2]): string => {
    const id = randomUUID();
    store.orders.set(id, orderIn('PAID', ['SOLD'], { ...options, id }));
    return id;
  };
  return {
    reader: new InMemoryOrderHistoryReader(store),
    staff: async (name) => {
      const id = randomUUID();
      store.staffNames.set(id, name);
      return id;
    },
    paidOrder: async ({ at, by }) => save({ paidAt: at, paymentClaimedBy: by }),
    unpaidOrder: async () => save({ paidAt: null }),
    log: async (entry) => {
      const { orderId, kind, detail, by, at } = entry;
      store.deliveryLog.push({ orderId, kind, detail: detail ?? null, by, at });
    },
  };
}

orderHistoryReaderContract('fake en memoria', world);
