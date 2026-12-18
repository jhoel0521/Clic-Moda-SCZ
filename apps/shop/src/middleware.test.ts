import { describe, expect, it, vi } from 'vitest';

vi.mock('astro:middleware', () => ({ defineMiddleware: (fn: unknown) => fn }));

const { onRequest } = await import('./middleware');

function run(next: () => Promise<Response>) {
  const context = {
    url: new URL('https://tienda.test/catalogo'),
    request: new Request('https://tienda.test/catalogo'),
    cookies: { get: () => undefined, set: () => undefined },
    clientAddress: '10.0.0.5',
    locals: {} as Record<string, unknown>,
  };
  return (onRequest as unknown as (c: typeof context, n: typeof next) => Promise<Response>)(
    context,
    next
  );
}

it('noindex — con SITE_NOINDEX=1 toda respuesta lleva X-Robots-Tag, incluida una redirección', async () => {
  vi.stubEnv('SITE_NOINDEX', '1');
  const page = await run(async () => new Response('ok'));
  const redirect = await run(async () => Response.redirect('https://tienda.test/', 303));
  vi.unstubAllEnvs();

  expect(page.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
  expect(redirect.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
  expect(redirect.status).toBe(303);
});

it('noindex — sin la variable la respuesta queda igual', async () => {
  vi.stubEnv('SITE_NOINDEX', '');
  const page = await run(async () => new Response('ok'));
  vi.unstubAllEnvs();

  expect(page.headers.get('X-Robots-Tag')).toBeNull();
});

it('la IP de la clienta es el último valor de X-Forwarded-For (no cambia con el noindex)', async () => {
  const context = {
    url: new URL('https://tienda.test/'),
    request: new Request('https://tienda.test/', {
      headers: { 'x-forwarded-for': '6.6.6.6, 203.0.113.9' },
    }),
    cookies: { get: () => undefined, set: () => undefined },
    clientAddress: '10.0.0.5',
    locals: {} as Record<string, unknown>,
  };
  await (
    onRequest as unknown as (c: typeof context, n: () => Promise<Response>) => Promise<Response>
  )(context, async () => new Response('ok'));

  expect(context.locals.clientIp).toBe('203.0.113.9');
});

// Un frasco de cookies falso con lo que llegó y lo que la página dejó puesto.
function jarWith(initial: Record<string, string>) {
  const sent: { name: string; value: string; options: Record<string, unknown> }[] = [];
  return {
    sent,
    get: (name: string) => (name in initial ? { value: initial[name]! } : undefined),
    set: (name: string, value: string, options: Record<string, unknown>) =>
      void sent.push({ name, value, options }),
  };
}

// Una visita a `path` con esas cookies; devuelve lo que el middleware puso en el frasco.
async function visitWith(path: string, cookies: Record<string, string>) {
  const jar = jarWith(cookies);
  const context = {
    url: new URL(`https://tienda.test${path}`),
    request: new Request(`https://tienda.test${path}`),
    cookies: jar,
    clientAddress: '10.0.0.5',
    locals: {} as Record<string, unknown>,
  };
  await (
    onRequest as unknown as (c: typeof context, n: () => Promise<Response>) => Promise<Response>
  )(context, async () => new Response('ok'));
  return jar.sent.filter((cookie) => cookie.name === 'cuenta');
}

function renewalCases(): void {
  it('SAP Cookie renewed by a visit: /cuenta/pedidos vuelve a poner `cuenta` con 400 días y el mismo valor', async () => {
    const [renewed, ...rest] = await visitWith('/cuenta/pedidos', { cuenta: 'abc' });
    expect(rest).toEqual([]);
    expect(renewed?.value).toBe('abc');
    expect(renewed?.options).toMatchObject({ maxAge: 34_560_000, secure: true, httpOnly: true });
  });

  it('SAP Cookie renewed by a visit: también /carrito, /pedido/<id> y /p/<slug>', async () => {
    for (const path of ['/carrito', '/pedido/7K3M9QX2AB', '/p/sandalia-mia']) {
      expect(await visitWith(path, { cuenta: 'abc' }), path).toHaveLength(1);
    }
  });
}

function untouchedCases(): void {
  it('SAP Catalog with a session: /catalogo y la portada no tocan la cookie', async () => {
    for (const path of ['/catalogo', '/', '/pedido/7K3M9QX2AB/vivo', '/cuentas']) {
      expect(await visitWith(path, { cuenta: 'abc' }), path).toEqual([]);
    }
  });

  it('sin cookie ninguna página la crea', async () => {
    for (const path of ['/cuenta', '/carrito', '/pedido/7K3M9QX2AB', '/p/sandalia-mia']) {
      expect(await visitWith(path, {}), path).toEqual([]);
    }
  });

  it('el valor se vuelve a poner tal como llegó, sin codificarlo otra vez', async () => {
    const [renewed] = await visitWith('/cuenta', { cuenta: 'a b/c+d%41' });
    expect(renewed?.value).toBe('a b/c+d%41');
  });
}

describe('cookie de sesión de la clienta', () => {
  renewalCases();
  untouchedCases();
});
