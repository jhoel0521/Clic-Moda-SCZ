import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module.js';
import {
  CARTS_REPOSITORY,
  type CartsRepository,
} from '../../src/orders/domain/carts.repository.port.js';
import { cartsRepositoryContract } from '../../src/orders/testing/carts-repository.contract.js';
import { truncateAll } from '../support/db.js';

let moduleRef: TestingModule;

const CONSUME = 'UPDATE carts SET consumed_at = $3, order_id = $2 WHERE code = $1';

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

describe('Infraestructura de pedidos (e2e)', () => {
  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  });

  afterAll(async () => {
    await moduleRef.close();
  });

  cartsContract();
});
