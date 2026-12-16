import { expect, it, vi } from 'vitest';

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
