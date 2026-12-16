import { Logger } from '@nestjs/common';
import type { RetentionRun } from '../../domain/retention-report.js';
import type { RetentionSettings } from '../../application/retention-settings.js';
import { RetentionSweeper } from './retention-sweeper.js';

const RUN: RetentionRun = {
  ...{ startedAt: new Date(), finishedAt: new Date(), mode: 'APPLY', trigger: 'SWEEPER' },
  ...{ neverPaidDays: 90, idleAccountDays: 365, ordersDeleted: 2, customersDeleted: 1 },
  ...{ accountsDeleted: 0, ordersHeldByCase: 0, ordersHeldByStock: 0 },
  ...{ conversationsDeleted: 0, conversationsHeldByCase: 0, agentLogsCleared: 0 },
};

function build(purge: RetentionSettings['purge'] = 'simulate') {
  const execute = vi.fn(async () => RUN);
  // Una pausa que solo termina al abortarse: así `start()` no gira sin parar.
  const sleep = vi.fn(
    (_ms: number, signal?: AbortSignal) =>
      new Promise<void>((resolve) => {
        if (signal?.aborted) resolve();
        signal?.addEventListener('abort', () => resolve());
      })
  );
  const settings = {
    neverPaidDays: 90,
    idleAccountDays: 365,
    purge,
    backupDays: 14,
    agentLogDays: 90,
  };
  const sweeper = new RetentionSweeper({ execute } as never, settings, sleep);
  return { sweeper, execute, sleep };
}

afterEach(() => {
  vi.restoreAllMocks();
});

function modeCasesPart1(): void {
  // DR «Default configuration»
  it('con simulate pide una pasada SIMULATE del barrido', async () => {
    const { sweeper, execute } = build('simulate');
    const pass = sweeper.runPass();
    await vi.waitFor(() =>
      expect(execute).toHaveBeenCalledWith({ mode: 'SIMULATE', trigger: 'SWEEPER' })
    );
    await sweeper.onApplicationShutdown();
    await pass;
  });
}

function modeCasesPart2(): void {
  // DR «Turned on»
  it('con on pide una pasada APPLY', async () => {
    const { sweeper, execute } = build('on');
    const pass = sweeper.runPass();
    await vi.waitFor(() =>
      expect(execute).toHaveBeenCalledWith({ mode: 'APPLY', trigger: 'SWEEPER' })
    );
    await sweeper.onApplicationShutdown();
    await pass;
  });

  it('con off, start() no pide nada', async () => {
    const { sweeper, execute } = build('off');

    sweeper.start();
    await Promise.resolve();

    expect(execute).not.toHaveBeenCalled();
  });
}

function modeCases(): void {
  modeCasesPart1();
  modeCasesPart2();
}

function startCases(): void {
  it('start() vuelve enseguida, corre una pasada y duerme 24 horas', async () => {
    const { sweeper, execute, sleep } = build('simulate');

    sweeper.start();

    await vi.waitFor(() => expect(sleep).toHaveBeenCalledWith(86_400_000, expect.anything()));
    expect(execute).toHaveBeenCalledTimes(1);
    await sweeper.onApplicationShutdown();
  });

  it('apagar la aplicación aborta la pausa y espera', async () => {
    const { sweeper, sleep } = build('simulate');
    sweeper.start();
    await vi.waitFor(() => expect(sleep).toHaveBeenCalled());

    await expect(sweeper.onApplicationShutdown()).resolves.toBeUndefined();
  });
}

class DatabaseError extends Error {
  readonly code = '57P01';
}

function logCases(): void {
  // DR «Failed pass»
  it('una pasada que falla se registra sin el mensaje y la siguiente vuelve a intentar', async () => {
    const { sweeper, execute, sleep } = build('on');
    const error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    execute.mockRejectedValueOnce(new DatabaseError('Ana 70000000'));
    sleep.mockResolvedValue(undefined);

    await sweeper.runPass();
    await sweeper.runPass();

    expect(error).toHaveBeenCalledTimes(1);
    expect(error.mock.calls[0]?.[0]).toBe(
      'La pasada de borrado por plazo falló: DatabaseError 57P01'
    );
    expect(String(error.mock.calls[0]?.[0])).not.toContain('Ana');
    expect(execute).toHaveBeenCalledTimes(2);
  });

  // DR «Recorded pass»
  it('la línea del log solo lleva conteos', async () => {
    const { sweeper, sleep } = build('on');
    const log = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    sleep.mockResolvedValue(undefined);

    await sweeper.runPass();

    expect(String(log.mock.calls[0]?.[0])).toMatch(
      /^Borrado por plazo \((simulación|real)\): pedidos \d+, clientas \d+, cuentas \d+, retenidos por un caso abierto \d+, retenidos por stock \d+, chats \d+, chats retenidos por un caso abierto \d+, registros del agente vaciados \d+$/
    );
  });
}

describe('RetentionSweeper', () => {
  describe('modo', modeCases);
  describe('arranque y apagado', startCases);
  describe('registro', logCases);
});
