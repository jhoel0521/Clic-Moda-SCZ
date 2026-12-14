import type { ExecutionContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerException, ThrottlerModule, ThrottlerStorage } from '@nestjs/throttler';
import { LoginThrottlerGuard } from '../../../identity/infrastructure/http/login-throttler.guard.js';
import { CartIssueThrottlerGuard } from '../../../orders/infrastructure/http/cart-issue-throttler.guard.js';
import type { ConfigService } from '@nestjs/config';
import {
  CART_ISSUE_THROTTLER_NAME,
  LOGIN_THROTTLER_NAME,
  throttlerOptions,
} from './throttling.module.js';

// Dos throttlers con límite 1, como los que registra `ThrottlingModule`.
async function build() {
  const moduleRef = await Test.createTestingModule({
    imports: [
      ThrottlerModule.forRoot([
        { name: LOGIN_THROTTLER_NAME, ttl: 60_000, limit: 1 },
        { name: CART_ISSUE_THROTTLER_NAME, ttl: 60_000, limit: 1 },
      ]),
    ],
    providers: [LoginThrottlerGuard, CartIssueThrottlerGuard],
  }).compile();
  await moduleRef.init();
  const storage = moduleRef.get(ThrottlerStorage);
  return {
    login: moduleRef.get(LoginThrottlerGuard),
    cart: moduleRef.get(CartIssueThrottlerGuard),
    increments: vi.spyOn(storage, 'increment'),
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

const names = (calls: unknown[][]): unknown[] => calls.map((call) => call[4]);
const loginRequest = { ip: '1.1.1.1', headers: {}, body: { email: 'Ana@Tienda.com' } };
const cartRequest = { ip: '2.2.2.2', headers: {}, body: {} };

function countingCases(): void {
  it('el guard de inicio de sesión cuenta solo `login` y bloquea al pasarse', async () => {
    const { login, increments } = await build();

    await expect(login.canActivate(contextOf(loginRequest))).resolves.toBe(true);
    await expect(login.canActivate(contextOf(loginRequest))).rejects.toBeInstanceOf(
      ThrottlerException
    );

    expect(names(increments.mock.calls)).toEqual([LOGIN_THROTTLER_NAME, LOGIN_THROTTLER_NAME]);
  });

  it('el guard de carritos cuenta solo `cart-issue` y bloquea al pasarse', async () => {
    const { cart, increments } = await build();

    await expect(cart.canActivate(contextOf(cartRequest))).resolves.toBe(true);
    await expect(cart.canActivate(contextOf(cartRequest))).rejects.toBeInstanceOf(
      ThrottlerException
    );

    expect(names(increments.mock.calls)).toEqual([
      CART_ISSUE_THROTTLER_NAME,
      CART_ISSUE_THROTTLER_NAME,
    ]);
  });
}

function isolationCases(): void {
  it('el cupo de uno no gasta el del otro', async () => {
    const { login, cart } = await build();
    const same = { ip: '3.3.3.3', headers: {}, body: { email: 'x@y.com' } };

    await login.canActivate(contextOf(same));

    await expect(cart.canActivate(contextOf(same))).resolves.toBe(true);
  });

  it('el rastreador de carritos es `cart:<ip>`', async () => {
    const { cart } = await build();

    const tracker = await (
      cart as unknown as { getTracker(request: object): Promise<string> }
    ).getTracker({ ip: '203.0.113.7' });

    expect(tracker).toBe('cart:203.0.113.7');
  });
}

describe('guards de límite por nombre de throttler', () => {
  countingCases();
  isolationCases();
});

describe('throttlerOptions', () => {
  it('devuelve los cinco throttlers con los valores de la configuración', () => {
    const values: Record<string, number> = {
      ...{ WEB_ORDER_LIMIT: 7, WEB_ORDER_WINDOW_SECONDS: 30 },
      ...{ CART_ISSUE_LIMIT: 20, CART_ISSUE_WINDOW_SECONDS: 600 },
    };
    const config = { get: (key: string) => values[key] } as unknown as ConfigService<never, true>;

    expect(throttlerOptions(config)).toEqual([
      { name: 'login', ttl: 900_000, limit: 5 },
      { name: 'cart-issue', ttl: 600_000, limit: 20 },
      { name: 'web-order', ttl: 30_000, limit: 7 },
      { name: 'web-order-no-ip', ttl: 30_000, limit: 200 },
      { name: 'web-order-read', ttl: 60_000, limit: 120 },
    ]);
  });
});
