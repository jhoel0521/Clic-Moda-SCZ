import { Logger, type ExecutionContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerModule, ThrottlerStorage } from '@nestjs/throttler';
import {
  LOGIN_THROTTLER_NAME,
  WEB_ORDER_NO_IP_THROTTLER_NAME,
  WEB_ORDER_THROTTLER_NAME,
} from '../../../shared/infrastructure/http/throttling.module.js';
import { WebOrderThrottlerGuard } from './web-order-throttler.guard.js';

async function build() {
  const moduleRef = await Test.createTestingModule({
    imports: [
      ThrottlerModule.forRoot([
        { name: LOGIN_THROTTLER_NAME, ttl: 60_000, limit: 1 },
        { name: WEB_ORDER_THROTTLER_NAME, ttl: 60_000, limit: 5 },
        { name: WEB_ORDER_NO_IP_THROTTLER_NAME, ttl: 60_000, limit: 5 },
      ]),
    ],
    providers: [WebOrderThrottlerGuard],
  }).compile();
  await moduleRef.init();
  return {
    guard: moduleRef.get(WebOrderThrottlerGuard),
    increments: vi.spyOn(moduleRef.get(ThrottlerStorage), 'increment'),
    warn: vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined),
  };
}

function contextOf(request: object): ExecutionContext {
  const response = { header: vi.fn() };
  return {
    getHandler: () => contextOf,
    getClass: () => Object,
    getType: () => 'http',
    switchToHttp: () => ({ getRequest: () => request, getResponse: () => response }),
  } as unknown as ExecutionContext;
}

// Cada llamada a `increment` trae (clave, ttl, límite, bloqueo, nombre del throttler).
const trackerOf = (guard: WebOrderThrottlerGuard, request: object): Promise<string> =>
  (guard as unknown as { getTracker(request: object): Promise<string> }).getTracker(request);

const namesOf = (calls: unknown[][]): unknown[] => calls.map((call) => call[4]);
const withIp = { ip: '10.0.0.1', headers: { 'x-forwarded-for': '10.0.0.1' } };
const withoutIp = { ip: '172.18.0.2', headers: {} };

describe('WebOrderThrottlerGuard', () => {
  afterEach(() => vi.restoreAllMocks());

  it('con X-Forwarded-For cuenta en web-order con la clave de la IP', async () => {
    const { guard, increments, warn } = await build();

    await expect(guard.canActivate(contextOf(withIp))).resolves.toBe(true);

    expect(namesOf(increments.mock.calls)).toEqual([WEB_ORDER_THROTTLER_NAME]);
    await expect(trackerOf(guard, withIp)).resolves.toBe('web-order:10.0.0.1');
    expect(warn).not.toHaveBeenCalled();
  });

  it('sin X-Forwarded-For cuenta en web-order-no-ip, con la clave sin-ip y un aviso', async () => {
    const { guard, increments, warn } = await build();

    await expect(guard.canActivate(contextOf(withoutIp))).resolves.toBe(true);

    expect(namesOf(increments.mock.calls)).toEqual([WEB_ORDER_NO_IP_THROTTLER_NAME]);
    await expect(trackerOf(guard, withoutIp)).resolves.toBe('web-order:sin-ip');
    expect(warn).toHaveBeenCalledWith(
      'Pedido web sin IP de la clienta: revisa el proxy y TRUST_PROXY'
    );
  });
});

describe('WebOrderThrottlerGuard, otros throttlers', () => {
  afterEach(() => vi.restoreAllMocks());

  it('un throttler que no es el suyo pasa sin contar', async () => {
    const { guard, increments } = await build();
    const handle = (guard as unknown as { handleRequest(props: object): Promise<boolean> })
      .handleRequest;
    const props = { context: contextOf(withIp), throttler: { name: LOGIN_THROTTLER_NAME } };

    await expect(handle.call(guard, props)).resolves.toBe(true);

    expect(increments).not.toHaveBeenCalled();
  });
});
