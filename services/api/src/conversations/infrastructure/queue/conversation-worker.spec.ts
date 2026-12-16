import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { type Env, envSchema } from '../../../shared/infrastructure/config/env.schema.js';
import type { FailStaleSendingUseCase } from '../../application/use-cases/fail-stale-sending.use-case.js';
import type { ProcessInboundUseCase } from '../../application/use-cases/process-inbound.use-case.js';
import { ConversationWorker } from './conversation-worker.js';

function build(mode: 'on' | 'off', process: () => Promise<boolean>) {
  const env = envSchema.parse({
    DB_PASSWORD: 'x',
    AUTH_JWT_KEY: 'k'.repeat(32),
    CONVERSATION_WORKER: mode,
    CONVERSATION_POLL_MS: '20',
  });
  const config = new ConfigService(env) as unknown as ConfigService<Env, true>;
  const processInbound = { execute: vi.fn(process) } as unknown as ProcessInboundUseCase;
  const failStale = { execute: vi.fn(async () => 0) } as unknown as FailStaleSendingUseCase;
  return {
    worker: new ConversationWorker(processInbound, failStale, config),
    processInbound,
    failStale,
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('ConversationWorker', () => {
  it('no arranca con CONVERSATION_WORKER=off', async () => {
    const { worker, processInbound } = build('off', async () => false);

    worker.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(500);
    await worker.onApplicationShutdown();

    expect(processInbound.execute).not.toHaveBeenCalled();
  });
});

describe('ConversationWorker encendido', () => {
  it('encendido, repite vueltas con la espera del sondeo y se detiene al apagar', async () => {
    const { worker, processInbound, failStale } = build('on', async () => false);

    worker.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(100);
    const calls = vi.mocked(processInbound.execute).mock.calls.length;
    const stop = worker.onApplicationShutdown();
    await vi.advanceTimersByTimeAsync(100);
    await stop;

    expect(calls).toBeGreaterThan(2);
    expect(failStale.execute).toHaveBeenCalled();
    expect(vi.mocked(processInbound.execute).mock.calls.length).toBeLessThanOrEqual(calls + 1);
  });
});

describe('ConversationWorker con fallos', () => {
  it('una vuelta que falla registra el error sin datos de la clienta y sigue', async () => {
    const error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    let round = 0;
    const { worker, processInbound } = build('on', async () => {
      if (++round === 1) throw new Error('falló con +59171234567');
      return false;
    });

    worker.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(1500);
    const stop = worker.onApplicationShutdown();
    await vi.advanceTimersByTimeAsync(100);
    await stop;

    expect(error).toHaveBeenCalledTimes(1);
    expect(String(error.mock.calls[0]?.[0])).not.toContain('+591');
    expect(vi.mocked(processInbound.execute).mock.calls.length).toBeGreaterThan(1);
  });
});
