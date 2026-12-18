import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { CatalogLookupAdapter } from '../../src/agent/infrastructure/catalog/catalog-lookup.adapter.js';
import { OrderLookupAdapter } from '../../src/agent/infrastructure/orders/order-lookup.adapter.js';
import { catalogLookupContract } from '../../src/agent/testing/catalog-lookup.contract.js';
import { orderLookupContract } from '../../src/agent/testing/order-lookup.contract.js';
import { GetPublicProductUseCase } from '../../src/catalog/application/use-cases/get-public-product.use-case.js';
import { ListPublicCatalogUseCase } from '../../src/catalog/application/use-cases/list-public-catalog.use-case.js';
import { FindChatOrderUseCase } from '../../src/orders/application/use-cases/find-chat-order.use-case.js';
import { ListChatOrdersUseCase } from '../../src/orders/application/use-cases/list-chat-orders.use-case.js';
import { PlaceOrderUseCase } from '../../src/orders/application/use-cases/place-order.use-case.js';
import { ReadCartUseCase } from '../../src/orders/application/use-cases/read-cart.use-case.js';
import { insertRefund } from '../orders/orders-sql.js';
import { startApp } from '../support/http.js';
import { drainAll, reconcileAll } from '../support/work.js';
import { seedAgentCatalog } from './fixtures/seed-agent-catalog.js';

let app: INestApplication;

beforeAll(async () => {
  // La creación espera a que el pedido salga de RESERVING, como en producción; el bucle de abajo vacía la cola.
  app = await startApp({ env: { ORDER_SETTLE_WAIT_MS: '5000' } });
});
afterAll(async () => {
  await app.close();
});

catalogLookupContract('Postgres', async () => {
  await seedAgentCatalog(app);
  const db = app.get(DataSource);
  return {
    lookup: new CatalogLookupAdapter(
      app.get(ListPublicCatalogUseCase),
      app.get(GetPublicProductUseCase)
    ),
    setUnits: async (sku, units) => {
      await db.query(
        `UPDATE stock_levels SET on_hand = $1 WHERE variant_id = (SELECT id FROM product_variants WHERE sku = $2)`,
        [units, sku]
      );
    },
  };
});

// OR «Refund notes never leave the staff routes»: el `A-0002` (pagado) lleva una `EXTRA` por devolver,
// con su nota, y otra ya devuelta por `CASH`, con su nota de registro. El contrato revisa que nada de eso
// llegue al agente.
async function seedRefunds(): Promise<void> {
  const db = app.get(DataSource);
  const rows: { id: string }[] = await db.query(`SELECT id FROM orders WHERE number = 2`);
  const orderId = rows[0]?.id as string;
  await insertRefund(db, { orderId, no: 1, kind: 'EXTRA', status: 'DUE', note: 'Pagó dos veces' });
  await insertRefund(db, {
    ...{ orderId, no: 2, kind: 'EXTRA', status: 'DONE', note: 'Pagó dos veces' },
    ...{ method: 'CASH', doneNote: 'Devuelto en la tienda' },
  });
}

orderLookupContract('Postgres', async () => {
  await seedAgentCatalog(app);
  await seedRefunds();
  const lookup = new OrderLookupAdapter(
    ...[app.get(FindChatOrderUseCase), app.get(ListChatOrdersUseCase), app.get(ReadCartUseCase)],
    ...[app.get(PlaceOrderUseCase), app.get(DataSource)]
  );
  return {
    lookup,
    // El pedido se aparta por la cola: se vacía mientras `hold` espera a que salga de RESERVING.
    hold: async (request) => {
      let done = false;
      const pending = lookup.hold(request).finally(() => {
        done = true;
      });
      while (!done) {
        await drainAll(app);
        await reconcileAll(app);
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      return pending;
    },
  };
});
