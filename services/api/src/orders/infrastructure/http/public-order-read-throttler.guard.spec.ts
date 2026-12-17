import type { ExecutionContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerModule, ThrottlerStorage } from '@nestjs/throttler';
import {
  WEB_ORDER_READ_THROTTLER_NAME,
  WEB_ORDER_THROTTLER_NAME,
} from '../../../shared/infrastructure/http/throttling.module.js';
import { PublicOrderReadThrottlerGuard } from './public-order-read-throttler.guard.js';

async function build() {
  const moduleRef = await Test.createTestingModule({
    imports: [
      ThrottlerModule.forRoot([
        { name: WEB_ORDER_THROTTLER_NAME, ttl: 60_000, limit: 5 },
        { name: WEB_ORDER_READ_THROTTLER_NAME, ttl: 60_000, limit: 5 },
      ]),
    ],
    providers: [PublicOrderReadThrottlerGuard],
  }).compile();
  await moduleRef.init();
  return {
    guard: moduleRef.get(PublicOrderReadThrottlerGuard),
    increments: vi.spyOn(moduleRef.get(ThrottlerStorage), 'increment'),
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

type Guard = PublicOrderReadThrottlerGuard;
type Internals = {
  getTracker(request: object): Promise<string>;
  handleRequest(p: object): unknown;
};
const internals = (guard: Guard): Internals => guard as unknown as Internals;
const namesOf = (calls: unknown[][]): unknown[] => calls.map((call) => call[4]);
const withIp = { ip: '10.0.0.1', headers: { 'x-forwarded-for': '10.0.0.1' } };
const withoutIp = { ip: '172.18.0.2', headers: {} };

describe('PublicOrderReadThrottlerGuard', () => {
  it('con X-Forwarded-For cuenta en web-order-read con la clave de la IP', async () => {
    const { guard, increments } = await build();

    await expect(guard.canActivate(contextOf(withIp))).resolves.toBe(true);

    expect(namesOf(increments.mock.calls)).toEqual([WEB_ORDER_READ_THROTTLER_NAME]);
    await expect(internals(guard).getTracker(withIp)).resolves.toBe('web-order-read:10.0.0.1');
  });

  it('sin X-Forwarded-For deja pasar sin contar', async () => {
    const { guard, increments } = await build();

    await expect(guard.canActivate(contextOf(withoutIp))).resolves.toBe(true);

    expect(increments).not.toHaveBeenCalled();
  });

  it('un throttler web-order pasa sin contar', async () => {
    const { guard, increments } = await build();
    const props = { context: contextOf(withIp), throttler: { name: WEB_ORDER_THROTTLER_NAME } };

    await expect(internals(guard).handleRequest(props)).resolves.toBe(true);

    expect(increments).not.toHaveBeenCalled();
  });
});

describe('PublicOrderReadThrottlerGuard: IPv6', () => {
  it('WC «IPv6 addresses of one network»: dos direcciones de una misma /64 dan la misma clave', async () => {
    const { guard } = await build();
    const tracker = (ip: string) => internals(guard).getTracker({ ip, headers: {} });

    const first = await tracker('2001:db8:1:2::1');
    const same = await tracker('2001:db8:1:2:ffff:ffff:ffff:ffff');
    const other = await tracker('2001:db8:1:3::1');

    expect(first).toBe(same);
    expect(other).not.toBe(first);
    expect(first).toBe('web-order-read:2001:db8:1:2::/64');
  });
});
