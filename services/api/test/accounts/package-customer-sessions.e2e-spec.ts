import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { SessionService } from '@nestjs/authentication';
import { DataSource } from 'typeorm';
import {
  CUSTOMER_SESSIONS,
  type CustomerSessionsPort,
} from '../../src/accounts/application/ports/customer-sessions.port.js';
import { startApp } from '../support/http.js';
import { countRows, truncateAccounts } from './accounts-sql.js';

let app: INestApplication;
let db: DataSource;
let port: CustomerSessionsPort;

beforeAll(async () => {
  app = await startApp();
  db = app.get(DataSource);
  port = app.get<CustomerSessionsPort>(CUSTOMER_SESSIONS);
});

beforeEach(async () => {
  await truncateAccounts(db);
});

afterAll(async () => {
  await app.close();
});

const live = (accountId: string) => countRows(db, 'customer_sessions', 'user_id', accountId);

// Una sesión más de la cuenta, como la de otro navegador (devuelve su id).
async function otherBrowser(accountId: string): Promise<string> {
  const issued = await app.get(SessionService).create(accountId);
  return issued.session.id;
}

describe('PackageCustomerSessions (fuera de una petición)', () => {
  it('open deja una sesión vigente en customer_sessions', async () => {
    const account = randomUUID();

    await port.open(account);

    expect(await live(account)).toBe(1);
  });

  it('closeOthers deja solo la indicada y closeAll deja 0', async () => {
    const account = randomUUID();
    const keep = await otherBrowser(account);
    await otherBrowser(account);

    await port.closeOthers(account, keep);
    expect(await live(account)).toBe(1);

    await port.closeAll(account);
    expect(await live(account)).toBe(0);
  });

  it('rotateCurrent da null y closeCurrent no lanza', async () => {
    expect(await port.rotateCurrent()).toBeNull();
    await expect(port.closeCurrent()).resolves.toBeUndefined();
  });
});
