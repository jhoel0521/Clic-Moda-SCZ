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
  brandName: 'Clic Moda SC',
  tagline: 'Calzado de moda',
  color: {
    primary: '#c7305a',
    dark: '#9e2647',
    light: '#db6988',
    soft: '#fbeef2',
    onPrimary: '#fff',
  },
  logo: null,
  seo: { title: 'Clic Moda SC', description: 'Calzado', shareImage: null },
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
  status: 'RESERVED',
  deliveryMode: 'PICKUP',
  totalCents: 28000,
  expiresAt: null,
  createdAt: '2026-12-08T19:10:00.000Z',
  lines: [],
};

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

function route(request) {
  const path = new URL(request.url, 'http://api').pathname;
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
    const { status, body } = route(request);
    response.writeHead(status, { 'Content-Type': 'application/json' });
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

async function runChecks(port, received) {
  await checkMiddleware(port);
  await checkBehindProxy(port, received);
  await checkCrossSite(port, received);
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
