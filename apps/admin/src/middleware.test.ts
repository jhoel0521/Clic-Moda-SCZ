import { afterEach, expect, it, vi } from 'vitest';
import { encodeSession, SESSION_COOKIE, type Session } from './lib/session';

vi.mock('astro:middleware', () => ({ defineMiddleware: (fn: unknown) => fn }));

const { onRequest } = await import('./middleware');

afterEach(() => vi.unstubAllGlobals());

const HOUR = 3_600_000;
const user = { id: 'u', email: 'a@b.c', name: 'Ana', roles: ['GERENTE' as const] };
const stored = (hoursAgo = 1, over: Partial<Session> = {}) =>
  encodeSession({ token: 'staff_x', user, renewedAt: Date.now() - hoursAgo * HOUR, ...over });

const next = vi.fn(async () => new Response('ok'));
const redirect = vi.fn((to: string) => new Response(null, { status: 302, headers: { Location: to } }));

// Una cookie y una API de mentira: `me` es lo que responde GET /auth/me (un número, un cuerpo o un fallo).
function setup(me: number | object | Error) {
  const fetchMock = vi.fn(async () => {
    if (me instanceof Error) throw me;
    return typeof me === 'number' ? new Response('{}', { status: me }) : new Response(JSON.stringify(me));
  });
  vi.stubGlobal('fetch', fetchMock);
  next.mockClear();
  const jar = { get: vi.fn(), set: vi.fn(), delete: vi.fn() };
  return { fetchMock, jar };
}

function run(path: string, jar: ReturnType<typeof setup>['jar'], cookie?: string) {
  jar.get.mockImplementation(() => (cookie ? { value: cookie } : undefined));
  const context = {
    url: new URL(`http://panel.test${path}`),
    cookies: jar,
    locals: {} as Record<string, unknown>,
    redirect,
  };
  const response = (onRequest as unknown as (c: typeof context, n: typeof next) => Promise<Response>)(context, next);
  return response.then((res) => ({ res, locals: context.locals }));
}

function protectionCases() {
  it('protección de pantallas — sin sesión redirige al inicio de sesión con el destino, sin llamar a la API', async () => {
    const { fetchMock, jar } = setup(200);

    const { res } = await run('/productos?x=1', jar);

    expect(res.headers.get('Location')).toBe('/login?next=%2Fproductos%3Fx%3D1');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('protección de pantallas — sin sesión las rutas /api responden 401 en JSON', async () => {
    const { jar } = setup(200);

    const { res } = await run('/api/catalog/products', jar);

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ message: 'Se requiere iniciar sesión' });
  });

  it('protección de pantallas — la entrada, su ruta y la de salir son públicas', async () => {
    const { jar } = setup(200);

    for (const path of ['/login', '/api/login', '/api/logout']) await run(path, jar);

    expect(next).toHaveBeenCalledTimes(3);
  });

  it('el nombre de la cookie es el esperado', () => {
    expect(SESSION_COOKIE).toBe('clic_admin_session');
  });
}

function sessionCases() {
  it('AS «Session ended from another device» — la API dice 401: borra la cookie y vuelve a la pantalla pedida', async () => {
    const { jar } = setup(401);

    const { res } = await run('/pedidos?q=A-0012', jar, stored());

    expect(res.headers.get('Location')).toBe('/login?next=%2Fpedidos%3Fq%3DA-0012');
    expect(jar.delete).toHaveBeenCalledWith(SESSION_COOKIE, { path: '/' });
    expect(next).not.toHaveBeenCalled();
  });

  it('AS «Roles changed» — usa los roles nuevos de la API y reescribe la cookie', async () => {
    const { jar } = setup({ ...user, roles: ['ATENCION'] });

    const { locals } = await run('/pedidos', jar, stored());

    expect((locals.session as Session).user.roles).toEqual(['ATENCION']);
    expect(jar.set).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('AS «API restarting» — sin respuesta o con un 500 abre la pantalla con la copia y no toca la cookie', async () => {
    for (const failure of [new TypeError('fetch failed'), 500, 404]) {
      const { jar } = setup(failure);

      const { locals } = await run('/pedidos', jar, stored());

      expect((locals.session as Session).user.name).toBe('Ana');
      expect(next).toHaveBeenCalledTimes(1);
      expect([jar.set, jar.delete].map((fn) => fn.mock.calls.length)).toEqual([0, 0]);
    }
  });
}

function hoursCases() {
  it('AS «Working for hours» — cookie escrita hace 9 horas: pasa y no se reescribe', async () => {
    const { jar } = setup(user);

    await run('/pedidos', jar, stored(9));

    expect(next).toHaveBeenCalledTimes(1);
    expect(jar.set).not.toHaveBeenCalled();
  });

  it('AS «Working for hours» — cookie escrita hace 25 horas: pasa y se reescribe', async () => {
    const { jar } = setup(user);

    await run('/pedidos', jar, stored(25));

    expect(next).toHaveBeenCalledTimes(1);
    expect(jar.set).toHaveBeenCalledTimes(1);
  });

  it('una cookie del formato viejo (sin hora) se comprueba y se reescribe', async () => {
    const { jar } = setup(user);
    const old = encodeURIComponent(JSON.stringify({ token: 'staff_x', user, expiresAt: 1 }));

    await run('/pedidos', jar, old);

    expect(jar.set).toHaveBeenCalledTimes(1);
  });
}

function loginCases() {
  it('/login con una cookie muerta muestra la entrada y borra la cookie', async () => {
    const { jar } = setup(401);

    const { res, locals } = await run('/login', jar, stored());

    expect(next).toHaveBeenCalledTimes(1);
    expect(res.status).toBe(200);
    expect(locals.session).toBeNull();
    expect(jar.delete).toHaveBeenCalledTimes(1);
  });

  it('/login con una cookie viva deja la sesión en `locals` (la pantalla lleva al inicio)', async () => {
    const { jar } = setup(user);

    const { locals } = await run('/login', jar, stored());

    expect((locals.session as Session).user.email).toBe('a@b.c');
  });

  it('/login sin cookie no llama a la API ni borra nada', async () => {
    const { fetchMock, jar } = setup(200);

    await run('/login', jar);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(jar.delete).not.toHaveBeenCalled();
  });
}

function cacheCases() {
  it('toda pantalla lleva `private, no-store`, también las redirecciones y las de otra pestaña sin sesión', async () => {
    const { jar } = setup(user);
    const screen = await run('/pedidos', jar, stored());
    const redirected = await run('/pedidos', setup(401).jar, stored());
    const login = await run('/login', setup(200).jar);

    for (const { res } of [screen, redirected, login])
      expect(res.headers.get('Cache-Control')).toBe('private, no-store');
  });
}

function cacheEdgeCases() {
  it('una redirección con cabeceras inmutables se copia y lleva `no-store`', async () => {
    const { jar } = setup(200);
    redirect.mockImplementationOnce((to: string) => Response.redirect(`http://panel.test${to}`, 302));

    const { res } = await run('/pedidos', jar);

    expect(res.headers.get('Cache-Control')).toBe('private, no-store');
    expect(res.status).toBe(302);
  });

  it('una respuesta que trae su propio Cache-Control lo conserva', async () => {
    const { jar } = setup(user);
    next.mockResolvedValueOnce(new Response('x', { headers: { 'Cache-Control': 'public, immutable' } }));

    const { res } = await run('/api/public/media/a.jpg', jar, stored());

    expect(res.headers.get('Cache-Control')).toBe('public, immutable');
  });
}

function staticCases() {
  it('los archivos y /_* pasan sin comprobar la sesión, sin tocar la cookie ni sus cabeceras', async () => {
    const { fetchMock, jar } = setup(user);

    for (const path of ['/_astro/app.js', '/favicon.svg', '/favicon.ico', '/apple-touch-icon.png']) {
      const { res } = await run(path, jar, stored());
      expect(res.headers.get('Cache-Control')).toBeNull();
    }

    expect(fetchMock).not.toHaveBeenCalled();
    expect([jar.set, jar.delete].map((fn) => fn.mock.calls.length)).toEqual([0, 0]);
  });

  it('/api/* con cookie no llama a /auth/me ni renueva ni borra la cookie', async () => {
    const { fetchMock, jar } = setup(401);

    await run('/api/orders', jar, stored(100));

    expect(fetchMock).not.toHaveBeenCalled();
    expect([jar.set, jar.delete].map((fn) => fn.mock.calls.length)).toEqual([0, 0]);
    expect(next).toHaveBeenCalledTimes(1);
  });
}

function noindexCases() {
  it('noindex — con SITE_NOINDEX=1 todas las respuestas llevan X-Robots-Tag, también la redirección a login', async () => {
    vi.stubEnv('SITE_NOINDEX', '1');
    const { jar } = setup(200);
    const redirected = await run('/productos', jar);
    const unauthorized = await run('/api/catalog/products', jar);
    const passed = await run('/login', jar);
    vi.unstubAllEnvs();

    for (const { res } of [redirected, unauthorized, passed]) {
      expect(res.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
    }
  });

  it('noindex — sin la variable no se agrega nada', async () => {
    vi.stubEnv('SITE_NOINDEX', '');
    const { jar } = setup(200);
    const { res } = await run('/login', jar);
    vi.unstubAllEnvs();

    expect(res.headers.get('X-Robots-Tag')).toBeNull();
  });
}

protectionCases();
sessionCases();
hoursCases();
loginCases();
cacheCases();
cacheEdgeCases();
staticCases();
noindexCases();
