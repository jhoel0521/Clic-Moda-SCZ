import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { DeleteAccountUseCase } from '../../src/accounts/application/use-cases/delete-account.use-case.js';
import {
  ACCOUNT_ERASURE_LOG,
  type AccountErasureLog,
} from '../../src/accounts/application/ports/account-erasure-log.port.js';
import { AccountsEraserAdapter } from '../../src/privacy/infrastructure/accounts/accounts-eraser.adapter.js';
import { accountEraserContract } from '../../src/privacy/testing/account-eraser.contract.js';
import { seedAccountOrder } from '../orders/orders-sql.js';
import { signUpCustomer } from '../support/accounts.js';
import { startApp } from '../support/http.js';

let app: INestApplication<App>;

beforeAll(async () => {
  app = await startApp({ env: { CUSTOMER_AUTH_LIMIT: '1000', CUSTOMER_LOGIN_LIMIT: '1000' } });
});

afterAll(async () => {
  await app.close();
});

const db = (): DataSource => app.get(DataSource);
const log = (): AccountErasureLog => app.get(ACCOUNT_ERASURE_LOG);
const adapter = (): AccountsEraserAdapter =>
  new AccountsEraserAdapter(app.get(DeleteAccountUseCase), log());

// El contrato del puerto contra el adaptador real, con cuentas creadas por el registro.
accountEraserContract('adaptador sobre accounts', async () => {
  await app.get(DataSource).query('TRUNCATE customer_accounts CASCADE');
  return {
    eraser: adapter(),
    seedAccount: async () => (await signUpCustomer(app)).account.id,
    accountExists: async (id) =>
      (await db().query('SELECT 1 FROM customer_accounts WHERE id = $1', [id])).length > 0,
  };
});

describe('AccountsEraserAdapter: el pedido pagado queda y el borrado se anota', () => {
  it('borrar una cuenta con un pedido PAID lo deja con la cuenta en nulo y anota el id', async () => {
    const { account } = await signUpCustomer(app);
    const order = await seedAccountOrder(db(), { accountId: account.id, status: 'PAID' });

    expect(await adapter().erase(account.id)).toBe(true);

    const rows: { account_id: string | null }[] = await db().query(
      'SELECT account_id FROM orders WHERE id = $1',
      [order.id]
    );
    expect(rows[0]?.account_id).toBeNull();
    expect(await log().since(new Date(0))).toContain(account.id);
  });

  it('un id que no es una cuenta da false', async () => {
    expect(await adapter().erase(randomUUID())).toBe(false);
  });
});
