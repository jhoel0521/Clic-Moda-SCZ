// Comprobación detrás del proxy: levanta una API de mentira y el servidor construido de la tienda y
// prueba lo que el contenedor de pruebas de Astro no corre: el middleware, la IP y la protección de origen.
// Uso: SITE_URL=https://tienda.example.bo pnpm --dir apps/shop build && pnpm --dir apps/shop check:proxy
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { fileURLToPath } from 'node:url';

const SHOP_DIR = fileURLToPath(new URL('..', import.meta.url));
const ENTRY = fileURLToPath(new URL('../dist/server/entry.mjs', import.meta.url));
const SITE = 'tienda.example.bo';
const CART = [{ slug: 'sandalia-mia', sku: 'MIA-37-BEI', units: 1 }];
const FORM = {
  accion: 'confirmar',
  nombre: 'Ana',
  whatsapp: '7123 4567',
  modalidad: 'PICKUP',
  clave: 'clave-0000-1111',
};

const SETTINGS = {
  brandName: 'Vera Shoes',
  tagline: 'Calzado de moda',
  color: {
    primary: '#c7305a',
    dark: '#9e2647',
    light: '#db6988',
    soft: '#fbeef2',
    onPrimary: '#fff',
  },
  logo: null,
  seo: { title: 'Vera Shoes', description: 'Calzado', shareImage: null },
  contact: { whatsapp: '59171234567', address: '', pickupHours: '', mapUrl: null },
  social: { instagram: null, tiktok: null, facebook: null },
  updatedAt: '2026-12-01T00:00:00.000Z',
};
const PRODUCT = {
  slug: 'sandalia-mia',
  name: 'Sandalia Mia',
  category: { name: 'Sandalias', slug: 'sandalias' },
  price: '280.00',
  priceVaries: false,
  availability: 'in_stock',
  updatedAt: '2026-12-01T00:00:00.000Z',
  description: null,
  photos: [],
  variants: [
    { size: '37', color: 'Beige', sku: 'MIA-37-BEI', price: '280.00', availability: 'in_stock' },
  ],
};
const ORDER = {
  id: '3f6c0a52-0000-4000-8000-000000000012',
  code: 'A-0012',
  linkCode: '7K3M9QX2AB',
  status: 'RESERVED',
  deliveryMode: 'PICKUP',
  totalCents: 28000,
  expiresAt: null,
  createdAt: '2026-12-08T19:10:00.000Z',
  lines: [],
};

const SESSION = 'clic_customer_sid=abc; Max-Age=2592000; Path=/; HttpOnly; SameSite=Lax';
const ACCOUNT = {
  id: '0a1b2c3d-0000-4000-8000-0000000000a1',
  email: 'ana@example.com',
  name: 'Ana',
  phone: '+59171234567',
  phoneValidated: false,
  hasPassword: true,
  hasGoogle: false,
  profileComplete: true,
};
const ACCOUNT_PAGES = [
  'entrar',
  'crear',
  'perfil',
  'google',
  'datos',
  'deseos',
  'nueva-clave',
  'salir',
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function fail(message) {
  throw new Error(`check:proxy: ${message}`);
}

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

// Las rutas de cuenta de la API de mentira; `null` si la ruta no es de cuenta.
function accountRoute(method, path, cookie = '') {
  if (path === '/public/account-options') return { status: 200, body: { google: false } };
  if (method === 'POST' && path === '/customer/auth/login') {
    return { status: 200, body: ACCOUNT, headers: { 'Set-Cookie': SESSION } };
  }
  if (method === 'GET' && path === '/customer/me') {
    // Una sesión que la API ya no reconoce: la cookie `cuenta` vale `vencida`.
    return cookie.includes('clic_customer_sid=vencida')
      ? { status: 401, body: null }
      : { status: 200, body: ACCOUNT };
  }
  if (method === 'PUT' && path === '/customer/me/password') {
    const headers = { 'Set-Cookie': SESSION.replace('=abc', '=nueva') };
    return { status: 200, body: ACCOUNT, headers };
  }
  if (path === '/customer/cart') return { status: 200, body: { lines: [] } };
  if (method === 'POST' && path === '/customer/orders/claim') {
    return { status: 200, body: { orderId: ORDER.id } };
  }
  return null;
}

function route(request) {
  const path = new URL(request.url, 'http://api').pathname;
  const mine = accountRoute(request.method, path, request.headers.cookie);
  if (mine) return mine;
  if (path === '/store-settings') return { status: 200, body: SETTINGS };
  if (path === '/public/checkout-rules') {
    return { status: 200, body: { maxPairs: 2, maxLines: 5, holdSeconds: 1800 } };
  }
  if (path === '/public/catalog/products/sandalia-mia') return { status: 200, body: PRODUCT };
  if (path === '/public/orders' && request.method === 'POST') return { status: 201, body: ORDER };
  return { status: 404, body: null };
}

// La API de mentira guarda cada petición que recibe, con sus cabeceras.
async function startFakeApi() {
  const received = [];
  const server = http.createServer((request, response) => {
    received.push({ method: request.method, path: request.url, headers: request.headers });
    const { status, body, headers = {} } = route(request);
    response.writeHead(status, { 'Content-Type': 'application/json', ...headers });
    response.end(JSON.stringify(body));
    request.resume();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { server, received, url: `http://127.0.0.1:${server.address().port}` };
}

function startShop(apiUrl, port) {
  const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), API_URL: apiUrl };
  return spawn(process.execPath, [ENTRY], { cwd: SHOP_DIR, env, stdio: 'ignore' });
}

// Una petición cruda (con las cabeceras que se quieran, también Host): fetch no deja fijarlas todas.
function send(port, { method = 'GET', path, headers = {}, body }) {
  return new Promise((resolve, reject) => {
    const request = http.request({ host: '127.0.0.1', port, method, path, headers }, (response) => {
      let text = '';
      response.on('data', (chunk) => (text += chunk));
      response.on('end', () =>
        resolve({ status: response.statusCode, headers: response.headers, text })
      );
    });
    request.on('error', reject);
    request.end(body);
  });
}

async function waitForShop(port, child) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (child.exitCode !== null) fail('el servidor de la tienda terminó antes de responder');
    try {
      await send(port, { path: '/robots.txt' });
      return;
    } catch {
      await sleep(200);
    }
  }
  fail('el servidor de la tienda no respondió a tiempo');
}

const cartCookie = () => `carrito=${encodeURIComponent(JSON.stringify(CART))}`;

function proxyHeaders(extra = {}) {
  return {
    Host: SITE,
    'X-Forwarded-Proto': 'https',
    Origin: `https://${SITE}`,
    'X-Forwarded-For': '198.51.100.9, 203.0.113.7',
    'Content-Type': 'application/x-www-form-urlencoded',
    Cookie: cartCookie(),
    ...extra,
  };
}

// El cuerpo de un formulario; URL.searchParams evita pedir otro global al lint.
function formBody(fields) {
  const { searchParams } = new URL('http://formulario.test/');
  for (const [name, value] of Object.entries(fields)) searchParams.set(name, value);
  return searchParams.toString();
}

const post = (port, fields, extra) =>
  send(port, {
    method: 'POST',
    path: '/carrito',
    headers: proxyHeaders(extra),
    body: formBody(fields),
  });

async function checkMiddleware(port) {
  const reply = await send(port, { path: '/contacto', headers: { Cookie: cartCookie() } });
  if (!reply.text.includes('Carrito, 1 par')) {
    fail('GET /contacto no pinta «Carrito, 1 par»: el middleware no está cableado');
  }
  console.log('ok  1. el middleware pinta «Carrito, 1 par»');
}

async function checkBehindProxy(port, received) {
  const reply = await post(port, FORM);
  if (reply.status !== 303) fail(`detrás del proxy el envío respondió ${reply.status}, no 303`);
  const sent = received.find((item) => item.method === 'POST' && item.path === '/public/orders');
  if (!sent) fail('la API de mentira no recibió el pedido');
  const ip = sent.headers['x-forwarded-for'];
  if (ip !== '203.0.113.7') fail(`la API recibió X-Forwarded-For «${ip}», no «203.0.113.7»`);
  console.log('ok  2. detrás del proxy responde 303 y la API recibe solo 203.0.113.7');
}

async function checkCrossSite(port, received) {
  const before = received.length;
  const reply = await post(
    port,
    { ...FORM, accion: 'agregar' },
    { 'Sec-Fetch-Site': 'cross-site' }
  );
  if (reply.status !== 403) fail(`el envío de otro sitio respondió ${reply.status}, no 403`);
  if (received.length !== before) fail('el envío de otro sitio llegó a la API');
  if ((reply.headers['set-cookie'] ?? []).some((cookie) => cookie.startsWith('carrito='))) {
    fail('el envío de otro sitio cambió la cookie del carrito');
  }
  console.log(
    'ok  3. el envío de otro sitio responde 403, no llega a la API y no cambia el carrito'
  );
}

const signIn = (port, path, extra) =>
  send(port, {
    method: 'POST',
    path,
    headers: proxyHeaders({ 'X-Forwarded-For': '203.0.113.7', ...extra }),
    body: formBody({ correo: 'ana@example.com', clave: 'secreta123' }),
  });

async function checkSessionCookie(port, received) {
  const reply = await signIn(port, '/cuenta/entrar');
  if (reply.status !== 303) fail(`POST /cuenta/entrar respondió ${reply.status}, no 303`);
  const cookie = (reply.headers['set-cookie'] ?? []).find((item) => item.startsWith('cuenta='));
  if (!cookie) fail('POST /cuenta/entrar no puso la cookie `cuenta`');
  const flags = cookie.toLowerCase();
  for (const flag of ['httponly', 'samesite=lax', 'secure', 'path=/', 'max-age=34560000']) {
    if (!flags.includes(flag)) fail(`la cookie \`cuenta\` no trae «${flag}»: ${cookie}`);
  }
  const login = received.find((item) => item.path === '/customer/auth/login');
  const ip = login?.headers['x-forwarded-for'];
  if (ip !== '203.0.113.7') fail(`el login recibió X-Forwarded-For «${ip}», no «203.0.113.7»`);
  console.log(
    'ok  4. entrar detrás del proxy pone `cuenta` con sus atributos y la IP de la clienta'
  );
}

async function checkForeignReturn(port) {
  const path = `/cuenta/entrar?volver=${encodeURIComponent('https://otro.sitio')}`;
  const reply = await signIn(port, path);
  const where = reply.headers['location'];
  if (reply.status !== 303 || where !== '/cuenta') {
    fail(`volver externo respondió ${reply.status} a «${where}», no 303 a /cuenta`);
  }
  console.log('ok  5. un `volver` de otro sitio termina en /cuenta');
}

async function checkAccountPage(port, received) {
  const headers = { Host: SITE, 'X-Forwarded-Proto': 'https', 'X-Forwarded-For': '203.0.113.7' };
  await send(port, { path: '/cuenta/datos', headers: { ...headers, Cookie: 'cuenta=abc' } });
  const asked = received.filter((item) => item.method === 'GET' && item.path === '/customer/me');
  const last = asked.at(-1);
  if (!last?.headers.cookie?.includes('clic_customer_sid=abc')) fail('la API no recibió la sesión');
  if (last.headers['x-forwarded-for'] !== '203.0.113.7')
    fail('la API no recibió la IP de la clienta');
  console.log('ok  6. /cuenta/datos llega a la API con la cookie y la IP de la clienta');
}

// Un envío de otro sitio a cada formulario de cuenta da 403 y no llega a la API (D18).
async function checkAccountCrossSite(port, received) {
  const before = received.length;
  for (const page of ACCOUNT_PAGES) {
    const reply = await send(port, {
      method: 'POST',
      path: `/cuenta/${page}`,
      headers: proxyHeaders({ 'Sec-Fetch-Site': 'cross-site', Cookie: 'cuenta=abc' }),
      body: formBody({ accion: 'quitar', slug: 'x', correo: 'a@b.co', clave: 'x' }),
    });
    if (reply.status !== 403) fail(`/cuenta/${page} desde otro sitio respondió ${reply.status}`);
  }
  if (received.length !== before) fail('un envío de otro sitio a /cuenta llegó a la API');
  console.log('ok  7. los formularios de /cuenta rechazan otro sitio con 403 y sin tocar la API');
}

// «Agregar a mi cuenta» desde otro sitio: 403, sin llegar a la API (order-page.test.ts no puede probarlo).
async function checkOrderCrossSite(port, received) {
  const before = received.length;
  const reply = await send(port, {
    method: 'POST',
    path: `/pedido/${ORDER.linkCode}`,
    headers: proxyHeaders({ 'Sec-Fetch-Site': 'cross-site', Cookie: 'cuenta=abc' }),
    body: formBody({}),
  });
  if (reply.status !== 403)
    fail(`«Agregar a mi cuenta» desde otro sitio respondió ${reply.status}`);
  if (received.length !== before) fail('«Agregar a mi cuenta» desde otro sitio llegó a la API');
  console.log('ok  8. «Agregar a mi cuenta» desde otro sitio responde 403 y no llega a la API');
}

// Las cookies `cuenta` de una respuesta (no `cuenta_google`). La prueba del middleware usa un frasco de cookies
// falso y no puede ver quién gana entre el middleware y la página: aquí se mira lo que sale de verdad.
const accountCookies = (reply) =>
  (reply.headers['set-cookie'] ?? []).filter((item) => item.startsWith('cuenta='));

const accountVisit = (port, cookie, extra = {}) =>
  send(port, {
    path: '/cuenta/datos',
    headers: {
      Host: SITE,
      'X-Forwarded-Proto': 'https',
      'X-Forwarded-For': '203.0.113.7',
      Cookie: cookie,
      ...extra,
    },
  });

// SAP «Cookie renewed by a visit»: una visita con sesión viva trae una sola `cuenta`, de 400 días.
async function checkCookieRenewed(port) {
  const cookies = accountCookies(await accountVisit(port, 'cuenta=abc'));
  if (cookies.length !== 1)
    fail(`/cuenta/datos con sesión puso ${cookies.length} cookies \`cuenta\`, no 1`);
  const [cookie] = cookies;
  if (!cookie.startsWith('cuenta=abc;') || !cookie.toLowerCase().includes('max-age=34560000')) {
    fail(`la cookie renovada no es «abc» por 400 días: ${cookie}`);
  }
  console.log('ok  9. /cuenta/datos con sesión viva trae una sola cookie `cuenta`, de 400 días');
}

// SAP «Cookie removed by the same visit»: con un 401 gana el borrado de la página sobre la renovación.
async function checkCookieRemoved(port) {
  const cookies = accountCookies(await accountVisit(port, 'cuenta=vencida'));
  if (cookies.length !== 1) fail(`con un 401 salieron ${cookies.length} cookies \`cuenta\`, no 1`);
  if (!/max-age=0|expires=thu, 01 jan 1970/i.test(cookies[0])) {
    fail(`con un 401 la cookie \`cuenta\` no quedó borrada: ${cookies[0]}`);
  }
  console.log('ok  10. /cuenta/datos con un 401 trae una sola cookie `cuenta`, borrada');
}

// SAP «Cookie replaced by the same visit»: al cambiar la contraseña gana la cookie nueva de la API.
async function checkCookieReplaced(port) {
  const reply = await send(port, {
    method: 'POST',
    path: '/cuenta/datos',
    headers: proxyHeaders({ 'X-Forwarded-For': '203.0.113.7', Cookie: 'cuenta=abc' }),
    body: formBody({ accion: 'clave', actual: 'vieja1234', nueva: 'nueva12345' }),
  });
  const cookies = accountCookies(reply);
  if (cookies.length !== 1)
    fail(`al cambiar la contraseña salieron ${cookies.length} cookies, no 1`);
  if (!cookies[0].startsWith('cuenta=nueva;')) fail(`la cookie no es la nueva: ${cookies[0]}`);
  console.log('ok  11. al cambiar la contraseña sale una sola cookie `cuenta`, la nueva');
}

// SAP «Cross-site sign-out everywhere»: `todos=si` desde otro sitio da 403 y no llega a la API.
async function checkEverywhereCrossSite(port, received) {
  const before = received.length;
  const reply = await send(port, {
    method: 'POST',
    path: '/cuenta/salir',
    headers: proxyHeaders({ 'Sec-Fetch-Site': 'cross-site', Cookie: 'cuenta=abc' }),
    body: formBody({ todos: 'si' }),
  });
  if (reply.status !== 403)
    fail(`salir de todos desde otro sitio respondió ${reply.status}, no 403`);
  if (received.length !== before) fail('salir de todos desde otro sitio llegó a la API');
  console.log('ok  12. «Cerrar sesión en todos» desde otro sitio responde 403 y no llega a la API');
}

async function runChecks(port, received) {
  await checkMiddleware(port);
  await checkBehindProxy(port, received);
  await checkCrossSite(port, received);
  await checkSessionCookie(port, received);
  await checkForeignReturn(port);
  await checkAccountPage(port, received);
  await checkAccountCrossSite(port, received);
  await checkOrderCrossSite(port, received);
  await checkCookieRenewed(port);
  await checkCookieRemoved(port);
  await checkCookieReplaced(port);
  await checkEverywhereCrossSite(port, received);
}

async function main() {
  if (!existsSync(ENTRY)) {
    fail('Falta el build: corre SITE_URL=https://tienda.example.bo pnpm --dir apps/shop build');
  }
  const api = await startFakeApi();
  const port = await freePort();
  const shop = startShop(api.url, port);
  try {
    await waitForShop(port, shop);
    await runChecks(port, api.received);
  } finally {
    shop.kill();
    api.server.close();
    api.server.closeAllConnections();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
