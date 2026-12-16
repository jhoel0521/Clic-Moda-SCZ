// Comprueba una instalación de producción desde afuera (siete puntos, ver design.md D12). Sin dependencias.
//
//   node scripts/check-deploy.mjs --tienda <url> --panel <url> [--enlaces 10] [--ip <IP>] [--inseguro]
//
// --ip: toda conexión va a esa IP con el nombre de la URL (sirve para *.localhost y para probar antes del DNS).
// --inseguro: acepta la CA local de Caddy (solo el ensayo).
import dns from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';

const USAGE =
  'Uso: node scripts/check-deploy.mjs --tienda <url> --panel <url> [--enlaces 10] [--ip <IP>] [--inseguro]';
const WHATSAPP_UA = 'WhatsApp/2.24.0';
const FACEBOOK_UA = 'facebookexternalhit/1.1';
const MAX_IMAGE_BYTES = 300 * 1024;
const CLOSED_PORTS = [5432, 10010, 10011, 10012];

const ok = (detalle = '') => ({ ok: true, detalle });
const bad = (detalle) => ({ ok: false, detalle });

function parseArgs(argv) {
  const opts = { enlaces: 10, inseguro: false };
  const values = {
    '--tienda': 'tienda',
    '--panel': 'panel',
    '--enlaces': 'enlaces',
    '--ip': 'ip',
  };
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    if (flag === '--inseguro') opts.inseguro = true;
    else if (values[flag] && argv[i + 1] !== undefined) opts[values[flag]] = argv[++i];
    else return null;
  }
  opts.enlaces = Number(opts.enlaces);
  const valid = opts.tienda && opts.panel && Number.isInteger(opts.enlaces) && opts.enlaces > 0;
  return valid ? opts : null;
}

// Resolución fija a la IP de --ip; sin ella, el DNS normal.
function lookupFor(ip) {
  if (!ip) return undefined;
  const family = net.isIP(ip);
  return (_host, options, callback) =>
    options?.all ? callback(null, [{ address: ip, family }]) : callback(null, ip, family);
}

// Opciones de https.request: IP fija, certificado de la CA local si se pidió y largo del cuerpo.
function requestOptions(url, ctx, { method = 'GET', headers = {}, body }) {
  const sized =
    body === undefined ? headers : { ...headers, 'content-length': Buffer.byteLength(body) };
  const options = {
    method,
    headers: sized,
    agent: false,
    timeout: 15000,
    lookup: lookupFor(ctx.ip),
  };
  if (url.protocol === 'https:') options.rejectUnauthorized = !ctx.inseguro;
  return options;
}

// Una petición sin seguir redirecciones: devuelve estado, cabeceras y cuerpo (hasta 5 MB).
function request(rawUrl, ctx, init = {}) {
  const url = new URL(rawUrl);
  const client = url.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const req = client.request(url, requestOptions(url, ctx, init), (res) =>
      collect(res, resolve, reject)
    );
    req.on('timeout', () => req.destroy(new Error(`sin respuesta de ${rawUrl}`)));
    req.on('error', reject);
    req.end(init.body);
  });
}

function collect(res, resolve, reject) {
  const chunks = [];
  let size = 0;
  res.on('data', (chunk) => {
    size += chunk.length;
    if (size <= 5 * 1024 * 1024) chunks.push(chunk);
  });
  res.on('end', () =>
    resolve({
      status: res.statusCode,
      headers: res.headers,
      body: Buffer.concat(chunks),
    })
  );
  res.on('error', reject);
}

const text = (res) => res.body.toString('utf8');
const decode = (value) =>
  value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

// Contenido de una etiqueta <meta property|name="clave" content="…">, en cualquier orden de atributos.
function metaContent(html, key) {
  for (const tag of html.match(/<meta\s[^>]*>/gi) ?? []) {
    const keyed = new RegExp(`(?:property|name)=["']${key}["']`, 'i').test(tag);
    const content = /content=("([^"]*)"|'([^']*)')/i.exec(tag);
    if (keyed && content) return decode(content[2] ?? content[3] ?? '');
  }
  return null;
}

function h1Of(html) {
  const match = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
  return match
    ? decode(match[1].replace(/<[^>]*>/g, ''))
        .replace(/\s+/g, ' ')
        .trim()
    : null;
}

async function checkRedirects({ tienda, ctx }) {
  const plain = await request(`http://${tienda.host}/catalogo`, ctx);
  const target = `https://${tienda.host}/catalogo`;
  if (plain.status !== 308 || plain.headers.location !== target) {
    return bad(
      `http://${tienda.host}/catalogo dio ${plain.status} hacia ${plain.headers.location}, no 308 a ${target}`
    );
  }
  const www = await request(`https://www.${tienda.host}/`, ctx);
  const place = www.headers.location ?? '';
  if (![301, 302, 307, 308].includes(www.status) || !place.startsWith(`https://${tienda.host}/`)) {
    return bad(`https://www.${tienda.host}/ dio ${www.status} hacia ${place}, no a la tienda`);
  }
  return ok('HTTP redirige con 308 y www va a la tienda');
}

async function checkHsts({ tienda, ctx }) {
  const res = await request(`https://${tienda.host}/`, ctx);
  const header = res.headers['strict-transport-security'] ?? '';
  const age = Number(/max-age=(\d+)/i.exec(header)?.[1] ?? 0);
  if (age < 31536000) return bad(`Strict-Transport-Security ausente o menor a un año: «${header}»`);
  if (/includeSubDomains|preload/i.test(header))
    return bad(`HSTS no debe llevar includeSubDomains ni preload: «${header}»`);
  return ok(header);
}

const urlsIn = (body) => body.match(/https?:\/\/[^\s<>"']+/g) ?? [];

async function sitemapUrls(tienda, ctx) {
  const res = await request(`https://${tienda.host}/sitemap.xml`, ctx);
  if (res.status !== 200) throw new Error(`sitemap.xml dio ${res.status}`);
  return [...text(res).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => decode(m[1]));
}

async function checkSitemap({ tienda, ctx }) {
  const robots = await request(`https://${tienda.host}/robots.txt`, ctx);
  const sitemap = await request(`https://${tienda.host}/sitemap.xml`, ctx);
  if (robots.status !== 200 || sitemap.status !== 200)
    return bad(`robots.txt dio ${robots.status} y sitemap.xml ${sitemap.status}`);
  // En el sitemap solo cuentan las <loc>: el espacio de nombres xmlns no es una página.
  const locs = [...text(sitemap).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => decode(m[1]));
  const all = [...urlsIn(text(robots)).map(decode), ...locs];
  const foreign = all.filter((url) => !url.startsWith(`https://${tienda.host}/`));
  if (all.length === 0) return bad('robots.txt y sitemap.xml no nombran ninguna URL');
  return foreign.length
    ? bad(`URL que no son https://${tienda.host}/…: ${foreign.slice(0, 3).join(', ')}`)
    : ok(`${all.length} URL`);
}

// Una URL de producto vista por un rastreador: título con precio, imagen JPEG de 1200 de ancho y 300 KB o menos.
async function previewProblem(url, agent, { tienda, ctx }) {
  const page = await request(url, ctx, { headers: { 'user-agent': agent } });
  if (page.status !== 200) return `${url} (${agent}) dio ${page.status}`;
  const html = text(page);
  const title = metaContent(html, 'og:title');
  const name = h1Of(html);
  if (!title || !name || !title.includes(name) || !title.includes('Bs')) {
    return `${url} (${agent}): og:title «${title}» no trae el nombre «${name}» y Bs`;
  }
  if (metaContent(html, 'og:image:width') !== '1200')
    return `${url} (${agent}): og:image:width no es 1200`;
  return imageProblem(metaContent(html, 'og:image'), url, tienda, ctx);
}

async function imageProblem(image, url, tienda, ctx) {
  if (!image?.startsWith(`https://${tienda.host}/m/`))
    return `${url}: og:image «${image}» no es https://${tienda.host}/m/…`;
  const res = await request(image, ctx);
  const type = res.headers['content-type'] ?? '';
  if (res.status !== 200 || !type.startsWith('image/jpeg'))
    return `${image} dio ${res.status} (${type})`;
  return res.body.length > MAX_IMAGE_BYTES
    ? `${image} pesa ${res.body.length} bytes (máximo ${MAX_IMAGE_BYTES})`
    : null;
}

async function checkLinkPreviews(env) {
  const products = (await sitemapUrls(env.tienda, env.ctx)).filter((url) =>
    new URL(url).pathname.startsWith('/p/')
  );
  if (products.length < env.enlaces)
    return bad(`el sitemap trae ${products.length} URL de producto y se piden ${env.enlaces}`);
  const problems = [];
  for (const url of products.slice(0, env.enlaces)) {
    for (const agent of [WHATSAPP_UA, FACEBOOK_UA]) {
      const problem = await previewProblem(url, agent, env);
      if (problem) problems.push(problem);
    }
  }
  return problems.length
    ? bad(problems.slice(0, 5).join(' | '))
    : ok(`${env.enlaces} enlaces con WhatsApp y Facebook`);
}

async function checkPanel({ panel, ctx }) {
  const res = await request(`https://${panel.host}/login`, ctx);
  return res.status === 200 ? ok() : bad(`https://${panel.host}/login dio ${res.status}`);
}

async function checkCrossSite({ tienda, ctx }) {
  const headers = {
    origin: 'https://otro.example',
    'content-type': 'application/x-www-form-urlencoded',
  };
  const res = await request(`https://${tienda.host}/carrito`, ctx, {
    method: 'POST',
    headers,
    body: 'x=1',
  });
  return res.status === 403 ? ok() : bad(`un POST desde otro sitio dio ${res.status}, no 403`);
}

// true si la conexión se establece (el puerto está abierto); falso si se rechaza o no responde en 3 s.
function isOpen(host, port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port, timeout: 3000 });
    socket.on('connect', () => (socket.destroy(), resolve(true)));
    socket.on('timeout', () => (socket.destroy(), resolve(false)));
    socket.on('error', () => resolve(false));
  });
}

async function checkClosedPorts({ tienda, ctx }) {
  const address = ctx.ip ?? (await dns.lookup(tienda.host)).address;
  const open = [];
  for (const port of CLOSED_PORTS) if (await isOpen(address, port)) open.push(port);
  return open.length
    ? bad(`puertos abiertos en ${address}: ${open.join(', ')}`)
    : ok(`${CLOSED_PORTS.join(', ')} cerrados en ${address}`);
}

// Aviso, no falla: con IPv6 sin IPv6 en Docker, todas las clientas compartirían una IP (D13).
async function warnIpv6({ tienda }) {
  const addresses = await dns.resolve6(tienda.host).catch(() => []);
  if (addresses.length > 0)
    console.log(`aviso  ${tienda.host} tiene registro AAAA (${addresses[0]}): bórralo (D13)`);
}

const CHECKS = [
  ['redirecciones HTTP y www', checkRedirects],
  ['HSTS', checkHsts],
  ['robots.txt y sitemap.xml', checkSitemap],
  ['enlaces de producto', checkLinkPreviews],
  ['panel', checkPanel],
  ['formulario de otro sitio', checkCrossSite],
  ['puertos cerrados', checkClosedPorts],
];

async function runCheck(check, env) {
  try {
    return await check(env);
  } catch (error) {
    return bad(error instanceof Error ? error.message : String(error));
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts) return (console.error(USAGE), 1);
  const side = (raw) => ({ host: new URL(raw).hostname });
  const ctx = { ip: opts.ip, inseguro: opts.inseguro };
  const env = {
    tienda: side(opts.tienda),
    panel: side(opts.panel),
    enlaces: opts.enlaces,
    ctx,
  };
  let failed = 0;
  for (const [index, [name, check]] of CHECKS.entries()) {
    const result = await runCheck(check, env);
    if (!result.ok) failed += 1;
    console.log(
      `${result.ok ? 'ok  ' : 'falla'} ${index + 1}. ${name}${result.detalle ? `: ${result.detalle}` : ''}`
    );
  }
  await warnIpv6(env);
  return failed ? 1 : 0;
}

process.exitCode = await main();
