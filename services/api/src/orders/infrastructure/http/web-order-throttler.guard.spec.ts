import { Logger, type ExecutionContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerModule, ThrottlerStorage } from '@nestjs/throttler';
import {
  LOGIN_THROTTLER_NAME,
  WEB_ORDER_ACCOUNT_THROTTLER_NAME,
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
        { name: WEB_ORDER_ACCOUNT_THROTTLER_NAME, ttl: 60_000, limit: 5 },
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

const customer = { id: 'cuenta-1', kind: 'customer' };

describe('WebOrderThrottlerGuard, con sesión de clienta', () => {
  afterEach(() => vi.restoreAllMocks());

  it('cuenta en web-order-account con la clave de la cuenta, con IP de la clienta', async () => {
    const { guard, increments, warn } = await build();
    const request = { ...withIp, user: customer };

    await expect(guard.canActivate(contextOf(request))).resolves.toBe(true);

    expect(namesOf(increments.mock.calls)).toEqual([WEB_ORDER_ACCOUNT_THROTTLER_NAME]);
    await expect(trackerOf(guard, request)).resolves.toBe('web-order-account:cuenta-1');
    expect(warn).not.toHaveBeenCalled();
  });

  it('sin X-Forwarded-For cuenta solo en la cuenta y no deja aviso de sin IP', async () => {
    const { guard, increments, warn } = await build();

    await expect(guard.canActivate(contextOf({ ...withoutIp, user: customer }))).resolves.toBe(
      true
    );

    expect(namesOf(increments.mock.calls)).toEqual([WEB_ORDER_ACCOUNT_THROTTLER_NAME]);
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('WebOrderThrottlerGuard, sin sesión de clienta', () => {
  afterEach(() => vi.restoreAllMocks());

  it('otro usuario que no es clienta cuenta como una petición sin sesión', async () => {
    const { guard, increments } = await build();
    const staff = { ...withIp, user: { id: 'persona-1', roles: [] } };

    await expect(guard.canActivate(contextOf(staff))).resolves.toBe(true);

    expect(namesOf(increments.mock.calls)).toEqual([WEB_ORDER_THROTTLER_NAME]);
  });

  it('el throttler de la cuenta no cuenta una petición sin sesión', async () => {
    const { guard, increments } = await build();
    const handle = (guard as unknown as { handleRequest(props: object): Promise<boolean> })
      .handleRequest;
    const throttler = { name: WEB_ORDER_ACCOUNT_THROTTLER_NAME };

    await expect(handle.call(guard, { context: contextOf(withIp), throttler })).resolves.toBe(true);

    expect(increments).not.toHaveBeenCalled();
  });
});
