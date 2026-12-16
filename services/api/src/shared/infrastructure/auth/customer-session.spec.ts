import { SessionCookieProvider } from '@nestjs/authentication';
import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  CUSTOMER_ROUTE,
  CustomerRoute,
  CustomerSessionProvider,
  type CustomerPrincipal,
} from './customer-session.js';

const ROUTE_METADATA = 'authentication:route';

class TestProvider extends CustomerSessionProvider {
  protected validate(): CustomerPrincipal {
    return { id: 'a', kind: 'customer' };
  }
}

function build(): TestProvider {
  const provider = new TestProvider();
  Object.assign(provider, { reflector: new Reflector() });
  return provider;
}

function contextOf(handler: object, host: object): ExecutionContext {
  return {
    getHandler: () => handler,
    getClass: () => host,
  } as unknown as ExecutionContext;
}

// El método `open` de una clase de prueba: lo que Nest recibe como `getHandler()`.
const openOf = (host: { prototype: object }): object =>
  Object.getOwnPropertyDescriptor(host.prototype, 'open')?.value;

class Plain {
  open(): void {}
}

class Marked {
  open(): void {}
}
Reflect.defineMetadata(CUSTOMER_ROUTE, true, Marked);

class OnMethod {
  @CustomerRoute()
  open(): void {}
}

describe('CustomerSessionProvider', () => {
  afterEach(() => vi.restoreAllMocks());

  it('sin la marca en el método ni en la clase no llama a super', async () => {
    const spy = vi.spyOn(SessionCookieProvider.prototype, 'authenticate');

    const result = await build().authenticate(contextOf(openOf(Plain), Plain));

    expect(result).toBeNull();
    expect(spy).not.toHaveBeenCalled();
  });

  it('con la marca en la clase llama a super', async () => {
    const spy = vi.spyOn(SessionCookieProvider.prototype, 'authenticate').mockResolvedValue(null);

    await build().authenticate(contextOf(openOf(Marked), Marked));

    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('con la marca en el método llama a super', async () => {
    const spy = vi.spyOn(SessionCookieProvider.prototype, 'authenticate').mockResolvedValue(null);

    await build().authenticate(contextOf(openOf(OnMethod), OnMethod));

    expect(spy).toHaveBeenCalledTimes(1);
  });
});

describe('CustomerRoute', () => {
  it('deja optional, public y providers en los metadatos', () => {
    class Optional {
      @CustomerRoute({ optional: true })
      open(): void {}
    }

    const metadata = Reflect.getMetadata(ROUTE_METADATA, openOf(Optional));

    expect(metadata).toEqual({
      optional: true,
      public: false,
      providers: [CustomerSessionProvider],
    });
  });

  it('sin opciones no marca optional', () => {
    const metadata = Reflect.getMetadata(ROUTE_METADATA, openOf(OnMethod));

    expect(metadata.optional).toBeUndefined();
    expect(metadata.public).toBe(false);
  });
});
