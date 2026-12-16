import { FakeClock } from '../../../shared/testing/fake-clock.js';
import type { RetentionRepository } from '../../domain/retention.repository.port.js';
import { AccountBook, FakeAccountEraser } from '../../testing/fake-account-eraser.js';
import { inMemoryRetentionHarness } from '../../testing/in-memory-retention.harness.js';
import { daysAgo, expired, NOW } from '../../testing/retention-contract-types.js';
import type { AccountEraserPort } from '../ports/account-eraser.port.js';
import type { RetentionSettings } from '../retention-settings.js';
import { GetPrivacyTermsUseCase } from './get-privacy-terms.use-case.js';
import { RunRetentionUseCase } from './run-retention.use-case.js';

const SETTINGS: RetentionSettings = {
  neverPaidDays: 90,
  idleAccountDays: 365,
  purge: 'simulate',
  backupDays: 14,
  agentLogDays: 90,
};

function build(settings: RetentionSettings = SETTINGS) {
  const book = new AccountBook();
  const { harness, repo } = inMemoryRetentionHarness(book);
  const eraser = new FakeAccountEraser(book);
  const useCase = new RunRetentionUseCase(repo, eraser, settings, new FakeClock(NOW));
  return { harness, repo, eraser, useCase, book };
}

// Dobles que fallan si se los llama: una simulación no puede borrar nada.
function throwingRepository(repo: RetentionRepository): RetentionRepository {
  const fail = (name: string) => async () => {
    throw new Error(`${name} no se debe llamar en una simulación`);
  };
  return Object.assign(Object.create(repo) as RetentionRepository, {
    purgeOrders: fail('purgeOrders'),
    purgeCustomers: fail('purgeCustomers'),
    purgeConversations: fail('purgeConversations'),
    idleAccounts: fail('idleAccounts'),
    clearAgentLogs: fail('clearAgentLogs'),
  });
}

const throwingEraser: AccountEraserPort = {
  erase: async () => {
    throw new Error('erase no se debe llamar en una simulación');
  },
  prune: async () => {
    throw new Error('prune no se debe llamar en una simulación');
  },
};

async function seedBusyWorld(h: ReturnType<typeof build>['harness']) {
  const customer = await h.seed.customer({ seenAt: daysAgo(100) });
  const ids = [
    await h.seed.order(expired({ customer })),
    await h.seed.order(expired({ status: 'CANCELLED', customer })),
  ];
  await h.seed.order(expired({ attention: 'RESERVING_TIMEOUT' }));
  await h.seed.order(expired({ stockReservation: 'ACTIVE' }));
  const account = await h.seed.account({ lastSignInAt: daysAgo(400) });
  return { ids, account, customer };
}

function simulateCasesPart1(): void {
  // DR «Simulated pass»
  it('una simulación informa lo que borraría y no borra nada', async () => {
    const { harness, useCase, book } = build();
    const { ids, account } = await seedBusyWorld(harness);

    const run = await useCase.execute({ mode: 'SIMULATE', trigger: 'CLI' });

    expect(run).toMatchObject({ ordersDeleted: 2, accountsDeleted: 1, mode: 'SIMULATE' });
    expect(await harness.read.orderExists(ids[0] as string)).toBe(true);
    expect(book.accounts.has(account)).toBe(true);
  });
}

function simulateCasesPart2(): void {
  // DR «Simulation with deletion turned on»
  it('con purge on, una simulación no llama a ningún borrado y solo agrega su fila', async () => {
    const { harness, repo, book } = build();
    await seedBusyWorld(harness);
    const useCase = new RunRetentionUseCase(
      throwingRepository(repo),
      throwingEraser,
      { ...SETTINGS, purge: 'on' },
      new FakeClock(NOW)
    );

    const run = await useCase.execute({ mode: 'SIMULATE', trigger: 'SWEEPER' });

    expect(run.ordersDeleted).toBe(2);
    expect(repo.runs).toHaveLength(1);
    expect(repo.orders.size).toBe(4);
    expect(book.accounts.size).toBe(1);
  });
}

function simulateCasesPart3(): void {
  // DR «Simulation counts chats»
  it('una simulación cuenta los chats sin borrarlos', async () => {
    const { harness, useCase } = build();
    const gone = await harness.seed.conversation({ lastMessageAt: daysAgo(91) });
    await harness.seed.conversation({ lastMessageAt: daysAgo(91), state: 'PERSON' });

    const run = await useCase.execute({ mode: 'SIMULATE', trigger: 'CLI' });

    expect([run.conversationsDeleted, run.conversationsHeldByCase]).toEqual([1, 1]);
    expect(await harness.read.conversationExists(gone)).toBe(true);
  });
}

function simulateCases(): void {
  simulateCasesPart1();
  simulateCasesPart2();
  simulateCasesPart3();
}

function applyCasesPart1(): void {
  it('una pasada real borra, cuenta lo retenido y guarda su fila con los dos plazos', async () => {
    const { harness, useCase } = build();
    const { ids, customer } = await seedBusyWorld(harness);

    const run = await useCase.execute({ mode: 'APPLY', trigger: 'SWEEPER' });

    expect(run).toMatchObject({
      ...{ ordersDeleted: 2, customersDeleted: 1, accountsDeleted: 1 },
      ...{ ordersHeldByCase: 1, ordersHeldByStock: 1 },
      ...{ conversationsDeleted: 0, conversationsHeldByCase: 0, agentLogsCleared: 0 },
    });
    expect(await harness.read.orderExists(ids[1] as string)).toBe(false);
    expect(await harness.read.customerExists(customer)).toBe(false);
    expect(await harness.read.runs()).toMatchObject([
      { mode: 'APPLY', trigger: 'SWEEPER', neverPaidDays: 90, idleAccountDays: 365 },
    ]);
  });
}

function applyCasesPart2(): void {
  it('con 120 cuentas sin uso, una pasada real las borra todas', async () => {
    const { harness, useCase, book } = build();
    for (let i = 0; i < 120; i++) await harness.seed.account({ lastSignInAt: daysAgo(400) });

    const run = await useCase.execute({ mode: 'APPLY', trigger: 'CLI' });

    expect(run.accountsDeleted).toBe(120);
    expect(book.accounts.size).toBe(0);
  });

  it('la pasada diaria poda el registro de borrados con backupDays más un día', async () => {
    const { useCase, eraser } = build();

    await useCase.execute({ mode: 'APPLY', trigger: 'SWEEPER' });

    expect(eraser.pruned).toEqual([new Date(NOW.getTime() - 15 * 86_400_000)]);
  });

  it('el comando (CLI) con APPLY no poda el registro', async () => {
    const { useCase, eraser } = build();

    await useCase.execute({ mode: 'APPLY', trigger: 'CLI' });

    expect(eraser.pruned).toEqual([]);
  });
}

function applyCases(): void {
  applyCasesPart1();
  applyCasesPart2();
}

function chatCases(): void {
  // DR «Chat whose only order is purged in the same run»
  it('el chat de quien solo tenía un pedido sin pagar se borra en la misma pasada', async () => {
    const { harness, useCase } = build();
    const phone = '+59170002001';
    const customer = await harness.seed.customer({ seenAt: daysAgo(100), phone });
    await harness.seed.order(expired({ statusSince: daysAgo(100), customer }));
    const chat = await harness.seed.conversation({ phone, lastMessageAt: daysAgo(91) });

    const run = await useCase.execute({ mode: 'APPLY', trigger: 'SWEEPER' });

    expect(run).toMatchObject({ ordersDeleted: 1, conversationsDeleted: 1 });
    expect(await harness.read.conversationExists(chat)).toBe(false);
  });

  it('una pasada real deja los chats que esperan a una persona y los cuenta', async () => {
    const { harness, useCase } = build();
    const chat = await harness.seed.conversation({
      lastMessageAt: daysAgo(91),
      state: 'WAITING_PERSON',
    });

    const run = await useCase.execute({ mode: 'APPLY', trigger: 'SWEEPER' });

    expect([run.conversationsDeleted, run.conversationsHeldByCase]).toEqual([0, 1]);
    expect(await harness.read.conversationExists(chat)).toBe(true);
  });
}

function agentCases(): void {
  // DR «Simulation counts bodies»
  it('una simulación con purge on cuenta los cuerpos sin vaciarlos ni llamar a clearAgentLogs', async () => {
    const { harness, repo } = build();
    const call = await harness.seed.agentCall({ createdAt: daysAgo(91), costMicroUsd: 500 });
    const useCase = new RunRetentionUseCase(
      throwingRepository(repo),
      throwingEraser,
      { ...SETTINGS, purge: 'on' },
      new FakeClock(NOW)
    );

    const run = await useCase.execute({ mode: 'SIMULATE', trigger: 'SWEEPER' });

    expect(run.agentLogsCleared).toBe(1);
    expect((await harness.read.agentCall(call))?.hasBody).toBe(true);
  });

  it('una pasada real vacía los cuerpos viejos, conserva el costo y deja los recientes', async () => {
    const { harness, useCase } = build();
    const old = await harness.seed.agentCall({ createdAt: daysAgo(91), costMicroUsd: 500 });
    const recent = await harness.seed.agentCall({ createdAt: daysAgo(89), costMicroUsd: 70 });

    const run = await useCase.execute({ mode: 'APPLY', trigger: 'CLI' });

    expect(run.agentLogsCleared).toBe(1);
    expect(await harness.read.agentCall(old)).toEqual({ hasBody: false, costMicroUsd: 500 });
    expect(await harness.read.agentCall(recent)).toEqual({ hasBody: true, costMicroUsd: 70 });
  });
}

function termsCases(): void {
  // DR «Terms by default»
  it('los plazos públicos salen de la configuración', async () => {
    const terms = await new GetPrivacyTermsUseCase(SETTINGS).execute();

    expect(terms).toEqual({ neverPaidDays: 90, idleAccountDays: 365, backupDays: 14 });
  });
}

describe('RunRetentionUseCase y GetPrivacyTermsUseCase', () => {
  describe('simulación', simulateCases);
  describe('pasada real', applyCases);
  describe('chats', chatCases);
  describe('registros del agente', agentCases);
  describe('plazos públicos', termsCases);
});
