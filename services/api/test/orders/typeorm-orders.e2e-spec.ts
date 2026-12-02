import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module.js';
import {
  CARTS_REPOSITORY,
  type CartsRepository,
} from '../../src/orders/domain/carts.repository.port.js';
import {
  ORDERS_REPOSITORY,
  type OrdersRepository,
} from '../../src/orders/domain/orders.repository.port.js';
import { cartsRepositoryContract } from '../../src/orders/testing/carts-repository.contract.js';
import {
  ordersCreateContract,
  ordersGuardContract,
  ordersModifyContract,
  type OrdersWorld,
} from '../../src/orders/testing/orders-repository.contract.js';
import { truncateAll } from '../support/db.js';
import { insertCustomer, insertOrderVariant } from './orders-sql.js';

let moduleRef: TestingModule;

const CONSUME = 'UPDATE carts SET consumed_at = $3, order_id = $2 WHERE code = $1';
const EVENTS_OF = 'SELECT type, payload FROM domain_events WHERE aggregate_id = $1 ORDER BY seq';

// Carritos: el consumo lo hace `OrdersRepository.create`; aquí lo imita una sentencia directa.
function cartsContract(): void {
  cartsRepositoryContract('TypeORM + Postgres', async () => {
    const db = moduleRef.get(DataSource);
    await truncateAll(db);
    return {
      carts: moduleRef.get<CartsRepository>(CARTS_REPOSITORY),
      consume: async (code, orderId, at) => {
        await db.query(CONSUME, [code.value, orderId, at]);
      },
    };
  });
}

// El mundo de los contratos de pedidos, con la base vacía.
async function ordersWorld(): Promise<OrdersWorld> {
  const db = moduleRef.get(DataSource);
  await truncateAll(db);
  return {
    orders: moduleRef.get<OrdersRepository>(ORDERS_REPOSITORY),
    carts: moduleRef.get<CartsRepository>(CARTS_REPOSITORY),
    newCustomer: () => insertCustomer(db),
    newVariant: () => insertOrderVariant(db),
    eventsOf: (orderId) => db.query(EVENTS_OF, [orderId]),
  };
}

// Creación completa y sus guardas, con los casos a la vez que prueban los candados de D8.
function ordersCreate(): void {
  ordersCreateContract('TypeORM + Postgres', ordersWorld);
  ordersGuardContract('TypeORM + Postgres', ordersWorld);
}

// `modify` y las lecturas; incluye dos `modify` a la vez sobre la misma fila.
function ordersModify(): void {
  ordersModifyContract('TypeORM + Postgres', ordersWorld);
}

describe('Infraestructura de pedidos (e2e)', () => {
  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  });

  afterAll(async () => {
    await moduleRef.close();
  });

  cartsContract();
  ordersCreate();
  ordersModify();
});
