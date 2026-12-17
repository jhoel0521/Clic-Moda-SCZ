import { afterEach, expect, it, vi } from 'vitest';
import { encodeSession, SESSION_COOKIE } from '../../lib/session';
import { POST as login } from './login';
import { POST as logout } from './logout';
import { POST as forward } from './[...path]';

afterEach(() => vi.unstubAllGlobals());

const stubApi = (status: number, body: unknown) => {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

const loginRequest = () =>
  new Request('http://panel.test/api/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'a@b.c', password: 'x' }),
  });

const cookieJar = () => {
  const set = vi.fn();
  return { set, jar: { set } };
};

type Handler = (context: never) => Promise<Response>;

it('Login — con credenciales válidas guarda el token en una cookie httpOnly y no lo devuelve', async () => {
  stubApi(200, {
    accessToken: 'staff_secreto',
    expiresInSeconds: 7_776_000,
    user: { id: 'u', email: 'a@b.c', name: 'Ana', roles: ['GERENTE'] },
  });
  const { set, jar } = cookieJar();

  const res = await (login as Handler)({ request: loginRequest(), cookies: jar } as never);

  expect(set).toHaveBeenCalledWith(
    SESSION_COOKIE,
    expect.any(String),
    expect.objectContaining({ httpOnly: true, sameSite: 'lax', maxAge: 34_560_000 })
  );
  expect(JSON.stringify(await res.json())).not.toContain('staff_secreto');
});

it('Login — con credenciales inválidas responde el error y no crea cookie', async () => {
  stubApi(401, { message: 'Credenciales inválidas' });
  const { set, jar } = cookieJar();

  const res = await (login as Handler)({ request: loginRequest(), cookies: jar } as never);

  expect(res.status).toBe(401);
  expect(set).not.toHaveBeenCalled();
});

const proxied = (
  path: string,
  extra: Record<string, unknown> = {},
  init: RequestInit = { method: 'POST', body: '{}' }
) =>
  (forward as Handler)({
    params: { path },
    request: new Request(`http://panel.test/api/${path}`, init),
    locals: { session: { token: 'jwt-de-sesion' } },
    ...extra,
  } as never);

it('Proxy — reenvía a la API con el token de la sesión y la clave de idempotencia', async () => {
  const fetchMock = stubApi(202, { id: 'cmd1' });

  await proxied('inventory/commands', {}, { method: 'POST', body: '{}', headers: { 'Idempotency-Key': 'adm-123' } });

  const [, init] = fetchMock.mock.calls[0] as unknown as [string, { headers: Record<string, string> }];
  expect(init.headers.Authorization).toBe('Bearer jwt-de-sesion');
  expect(init.headers['Idempotency-Key']).toBe('adm-123');
});

it('Proxy — rechaza rutas de la API que el panel no expone', async () => {
  const fetchMock = stubApi(200, {});

  const res = await proxied('identity/users');

  expect(res.status).toBe(404);
  expect(fetchMock).not.toHaveBeenCalled();
});

const stubBinary = (status: number, body: BodyInit | null, headers: Record<string, string> = {}) => {
  const fetchMock = vi.fn(async () => new Response(body, { status, headers }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

it('Imágenes — reenvía la subida multipart con su tipo y el token, sin reinterpretarla', async () => {
  const fetchMock = stubBinary(201, JSON.stringify({ id: 'm1' }), { 'content-type': 'application/json' });
  const type = 'multipart/form-data; boundary=xyz';

  const res = await proxied('media', {}, { method: 'POST', body: 'cuerpo-binario', headers: { 'Content-Type': type } });

  const [url, init] = fetchMock.mock.calls[0] as unknown as [
    string,
    { headers: Record<string, string>; body: ArrayBuffer },
  ];
  expect([url.endsWith('/media'), init.headers.Authorization, init.headers['content-type']]).toEqual([
    true,
    'Bearer jwt-de-sesion',
    type,
  ]);
  expect(new TextDecoder().decode(init.body)).toBe('cuerpo-binario');
  expect(res.status).toBe(201);
});

it('Imágenes — devuelve los bytes y las cabeceras de caché tal cual', async () => {
  stubBinary(200, new Uint8Array([1, 2, 3]), {
    'content-type': 'image/jpeg',
    'cache-control': 'public, immutable',
    etag: '"e"',
  });

  const res = await proxied('public/media/abc/link-1.jpg', {}, { method: 'GET' });

  expect([res.headers.get('content-type'), res.headers.get('etag')]).toEqual(['image/jpeg', '"e"']);
  expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
});

it('Imágenes — un borrado responde 204 sin cuerpo y no se exponen otras rutas con prefijo parecido', async () => {
  stubBinary(204, null);

  expect((await proxied('media/abc', {}, { method: 'DELETE' })).status).toBe(204);
  expect((await proxied('mediaextra')).status).toBe(404);
});

const attachment =
  'conversations/3f8a1c52-9b7e-4d21-8c63-5a0e7d9b1f44/attachments/9a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4c5d';

it('SIM Attachment download — sale con disposición, nosniff y política aunque la API no las mande', async () => {
  stubBinary(200, new Uint8Array([1, 2]), { 'content-type': 'image/jpeg' });

  const res = await proxied(attachment, {}, { method: 'GET' });

  expect(res.headers.get('content-type')).toBe('image/jpeg');
  expect(res.headers.get('content-disposition')).toBe('inline');
  expect(res.headers.get('x-content-type-options')).toBe('nosniff');
  expect(res.headers.get('content-security-policy')).toBe("default-src 'none'; sandbox");
  expect(res.headers.get('cache-control')).toBe('private, no-store');
});

it('SIM Attachment download — una política más laxa de la API no se respeta', async () => {
  stubBinary(200, new Uint8Array([1]), { 'content-security-policy': 'default-src *', 'x-content-type-options': '' });

  const res = await proxied(attachment, {}, { method: 'GET' });

  expect(res.headers.get('content-security-policy')).toBe("default-src 'none'; sandbox");
  expect(res.headers.get('x-content-type-options')).toBe('nosniff');
});

it('SIM Attachment download — una imagen de media sigue saliendo con sus cabeceras de hoy', async () => {
  stubBinary(200, new Uint8Array([1]), { 'content-type': 'image/png', 'cache-control': 'public, immutable' });

  const res = await proxied('public/media/abc/link-1.png', {}, { method: 'GET' });

  expect(res.headers.get('cache-control')).toBe('public, immutable');
  expect(res.headers.get('content-security-policy')).toBeNull();
  expect(res.headers.get('x-content-type-options')).toBeNull();
});

it('SIM Simulator upload — el multipart del simulador viaja sin reinterpretarse', async () => {
  const fetchMock = stubBinary(201, JSON.stringify({ messageId: 'm1' }), { 'content-type': 'application/json' });
  const type = 'multipart/form-data; boundary=abc';

  const res = await proxied(
    'channel/simulator/inbound',
    {},
    { method: 'POST', body: 'bytes', headers: { 'Content-Type': type } }
  );

  const [, init] = fetchMock.mock.calls[0] as unknown as [
    string,
    { headers: Record<string, string>; body: ArrayBuffer },
  ];
  expect([init.headers['content-type'], new TextDecoder().decode(init.body), res.status]).toEqual([type, 'bytes', 201]);
});

it('SIM Chat routes — la lista de chats se reenvía como JSON con el token', async () => {
  const fetchMock = stubApi(200, { items: [] });

  await proxied('conversations', {}, { method: 'GET' });

  const [, init] = fetchMock.mock.calls[0] as unknown as [string, { headers: Record<string, string> }];
  expect(init.headers.Authorization).toBe('Bearer jwt-de-sesion');
});

// Salir (D9): la API se simula con un estado, o sin respuesta (null); la cookie y la respuesta salen de la tabla.
const user = { id: 'u', email: 'a@b.c', name: 'Ana', roles: ['GERENTE'] };
const sessionCookie = encodeSession({ token: 'staff_abc', user, renewedAt: 1 } as never);

async function leave(apiStatus: number | null, body?: unknown, withCookie = true) {
  const fetchMock = vi.fn(async () => {
    if (apiStatus === null) throw new DOMException('timeout', 'TimeoutError');
    return new Response(null, { status: apiStatus });
  });
  vi.stubGlobal('fetch', fetchMock);
  const jar = { get: vi.fn(() => (withCookie ? { value: sessionCookie } : undefined)), delete: vi.fn() };
  const request = new Request('http://panel.test/api/logout', {
    method: 'POST',
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const res = await (logout as Handler)({ request, cookies: jar } as never);
  const sent = fetchMock.mock.calls[0] as unknown as [string, { headers: Record<string, string> }] | undefined;
  return { res, json: await res.json(), deleted: jar.delete.mock.calls.length === 1, sent };
}

const DEVICE = { everywhere: false };
const ALL = { everywhere: true };

it('Salir — este dispositivo con 204 o 401 borra la cookie y responde 200 sin aviso', async () => {
  for (const status of [204, 401]) {
    const out = await leave(status, DEVICE);

    expect([out.res.status, out.json, out.deleted]).toEqual([200, { ok: true }, true]);
  }
});

it('AS «Leaving this device without the API» — otra respuesta o ninguna en 3 s borra la cookie y avisa', async () => {
  for (const status of [500, null]) {
    const out = await leave(status, DEVICE);

    expect([out.res.status, out.json, out.deleted]).toEqual([200, { ok: true, aviso: 'salio-sin-confirmar' }, true]);
  }
});

it('AS «Everywhere succeeds» — con 204 borra la cookie y avisa que salió de todos', async () => {
  const out = await leave(204, ALL);

  expect([out.res.status, out.json, out.deleted]).toEqual([200, { ok: true, aviso: 'salio-de-todos' }, true]);
  expect(out.sent?.[0]).toMatch(/\/auth\/logout\/all$/);
  expect(out.sent?.[1].headers.Authorization).toBe('Bearer staff_abc');
});

it('AS «Everywhere with an ended session» — con 401 responde 200 con «sesion-ya-cerrada» y borra la cookie', async () => {
  const out = await leave(401, ALL);

  expect([out.res.status, out.json, out.deleted]).toEqual([200, { ok: true, aviso: 'sesion-ya-cerrada' }, true]);
});

it('AS «Everywhere fails» — con otra respuesta o ninguna responde 502 y conserva la cookie', async () => {
  for (const status of [500, null]) {
    const out = await leave(status, ALL);

    expect([out.res.status, out.deleted]).toEqual([502, false]);
    expect(out.json).toEqual({ message: 'No pudimos cerrar tus sesiones. Intenta de nuevo.' });
  }
});

it('Salir — sin cookie no llama a la API: este dispositivo sale sin aviso y «todos» cuenta como un 401', async () => {
  const device = await leave(204, DEVICE, false);
  const all = await leave(204, ALL, false);

  expect([device.sent, device.json]).toEqual([undefined, { ok: true }]);
  expect([all.sent, all.json]).toEqual([undefined, { ok: true, aviso: 'sesion-ya-cerrada' }]);
});

it('Salir — sin cuerpo vale «este dispositivo» y llama a /auth/logout', async () => {
  const out = await leave(204);

  expect(out.sent?.[0]).toMatch(/\/auth\/logout$/);
  expect(out.json).toEqual({ ok: true });
});
