import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FALLBACK_SETTINGS } from '../lib/settings';
import type { PublicOrder } from '../lib/orders';
import { account, refundOf, stubApi, withWhatsapp, type ApiWorld } from '../test/api-stub';
import { callsTo, visibleText } from '../test/account-harness';
import { cookieHeader, cookieNamed, setCookies } from '../test/cookies';
import { testLocals } from '../test/locals';
import Pedido from './pedido/[id].astro';

// Sin SITE_URL de fuera, el origen del mensaje es el de la petición.
beforeEach(() => vi.stubEnv('SITE_URL', ''));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const ID = '3f6c0a52-0000-4000-8000-000000000012';
const LINK = '7K3M9QX2AB';
const order = (over: Partial<PublicOrder> = {}): PublicOrder => ({
  id: ID,
  code: 'A-0012',
  linkCode: '7K3M9QX2AB',
  status: 'RESERVED',
  deliveryMode: 'PICKUP',
  totalCents: 28000,
  expiresAt: '2026-12-08T19:40:00.000Z',
  createdAt: '2026-12-08T19:10:00.000Z',
  lines: [
    {
      lineNo: 1,
      productName: 'Sandalia Mia',
      slug: 'sandalia-mia',
      size: '37',
      color: 'Beige',
      sku: 'MIA-37-BEI',
      units: 1,
      priceCents: 28000,
      status: 'ACTIVE',
      photo: { alt: 'Sandalia Mia', thumb: '/m/p1/thumb-3.webp', card: '/m/p1/card-3.webp' },
    },
  ],
  ...over,
});

async function open(id: string, world: ApiWorld, clientIp: string | null = null) {
  const api = stubApi({ settings: withWhatsapp(), ...world });
  const container = await AstroContainer.create();
  const response = await container.renderToResponse(Pedido, {
    params: { id },
    request: new Request(`https://tienda.test/pedido/${id}`),
    locals: testLocals({ clientIp }),
  });
  return { response, api, html: await response.clone().text() };
}

interface Visit {
  method?: 'GET' | 'POST';
  cookies?: Record<string, string>;
  query?: string;
}

// Abre `/pedido/<param>` como lo haría un navegador: con método, cookies y consulta.
async function visit(param: string, world: ApiWorld, options: Visit = {}) {
  const api = stubApi({ settings: withWhatsapp(), ...world });
  const container = await AstroContainer.create();
  const headers = options.cookies ? { cookie: cookieHeader(options.cookies) } : undefined;
  const response = await container.renderToResponse(Pedido, {
    params: { id: param },
    request: new Request(`https://tienda.test/pedido/${param}${options.query ?? ''}`, {
      method: options.method ?? 'GET',
      ...(headers ? { headers } : {}),
    }),
    locals: testLocals(),
  });
  return { response, api, cookies: setCookies(response) };
}
const SESSION = { cuenta: 'abc' };
const byLink = (orderLinks: ApiWorld['orderLinks'], extra: ApiWorld = {}): ApiWorld => ({
  orders: { [LINK]: order(), [ID]: order() },
  account: account(),
  orderLinks,
  ...extra,
});
const PAID = { status: 'PAID', expiresAt: null } as const;
const show = (over: Partial<PublicOrder> = {}, world: ApiWorld = {}) =>
  open(ID, { orders: { [ID]: order(over) }, ...world });

function reservedCases(): void {
  it('SK Reserved order page: código, línea con foto, total y hora de Bolivia', async () => {
    const { html } = await show();
    for (const text of ['A-0012', 'Sandalia Mia', 'Talla 37', 'Beige', 'Bs 280,00'])
      expect(html).toContain(text);
    expect(html).toContain('Apartado hasta las 15:40');
    expect(html).toContain('/m/p1/thumb-3.webp');
    expect(html).toContain('Recojo en el showroom');
  });
}

function whatsappCases(): void {
  it('SK Message for one pair: el href de wa.me lleva el texto del pedido', async () => {
    const { html } = await show();
    const href = /href="([^"]+)"[^>]*>\s*Pagar por WhatsApp/.exec(html)?.[1] ?? '';
    const text = decodeURIComponent(new URL(href.replaceAll('&amp;', '&')).search.slice(6));
    expect(text).toBe(
      'Pedido A-0012\nSandalia Mia, talla 37, beige\nTotal: Bs 280,00\nVer pedido: https://tienda.test/pedido/7K3M9QX2AB\nQuiero pagar.'
    );
    expect(html).toContain('Pagar por WhatsApp');
    expect(html).toMatch(/rel="noreferrer"/);
  });

  it('SK Shop without WhatsApp: sin botón, con el código y el enlace a Contacto', async () => {
    const { html } = await show({}, { settings: FALLBACK_SETTINGS });
    expect(html).not.toContain('Pagar por WhatsApp');
    expect(html).toContain('Escríbenos con tu código A-0012');
    expect(html).toContain('href="/contacto"');
  });
}

function stateCases(): void {
  it('SK Paid order: dice Pagado y que el equipo escribe por WhatsApp', async () => {
    const { html } = await show({ status: 'PAID', expiresAt: null });
    expect(html).toContain('Pagado');
    expect(html).toContain('El equipo te escribe por WhatsApp');
    expect(html).not.toContain('Pagar por WhatsApp');
  });
}

function deliveryStepCases(): void {
  it('SK Ready for pickup: dice Listo para recoger y que muestre su código', async () => {
    const { html } = await show({ status: 'PAID', expiresAt: null, deliveryStatus: 'PREPARED' });
    expect(html).toContain('Listo para recoger');
    expect(html).toContain('Te esperamos en el showroom a la hora acordada.');
    expect(html).toContain('Si no tienes cita, escríbenos por WhatsApp.');
    expect(html).not.toContain('El equipo te escribe por WhatsApp');
  });

  it('SK Ready to send: dice Listo para enviar y que escriben cuando salga', async () => {
    const { html } = await show({
      status: 'PAID',
      expiresAt: null,
      deliveryMode: 'DELIVERY',
      deliveryStatus: 'PREPARED',
    });
    expect(html).toContain('Listo para enviar');
    expect(html).toContain('Ya lo preparamos para ti. Te escribimos por WhatsApp cuando salga.');
  });

  it('SK Ready for the terminal: dice Listo para enviar y que lo llevan a la terminal', async () => {
    const { html } = await show({ ...PAID, deliveryMode: 'TERMINAL', deliveryStatus: 'PREPARED' });
    expect(html).toContain('Listo para enviar');
    expect(html).toContain('Lo llevamos a la terminal y te escribimos por WhatsApp.');
  });
}

function sentAndReturnedPageCases(): void {
  it('SK On the way: a domicilio y por terminal dicen En camino y quién paga el viaje', async () => {
    const home = await show({ ...PAID, deliveryMode: 'DELIVERY', deliveryStatus: 'SENT' });
    expect(home.html).toContain('En camino');
    expect(home.html).toContain('El viaje lo pagas al recibirlo.');
    const terminal = await show({ ...PAID, deliveryMode: 'TERMINAL', deliveryStatus: 'SENT' });
    expect(terminal.html).toContain('Tu pedido va rumbo a tu ciudad.');
    expect(terminal.html).toContain('El envío lo pagas ahí.');
  });

  it('SK Closed with a return: sin devoluciones dice que no hay dinero por devolver y cierra la lectura', async () => {
    const { html } = await show({ ...PAID, deliveryStatus: 'RETURNED' });
    expect(html).toContain('Pedido con devolución');
    expect(html).toContain('No hay dinero por devolver en este pedido.');
    expect(html).toContain('data-final="true"');
  });
}

function modeLineCases(): void {
  it('SK Terminal order: dice Envío por terminal, sin la ciudad ni la guía ni la cita', async () => {
    const secret = {
      city: 'Cochabamba',
      tracking: 'GUIA-998877',
      pickupAt: '2026-12-19T19:00:00Z',
      recipientName: 'Persona Ajena',
      note: 'nota interna',
    };
    const { html } = await show({ ...PAID, deliveryMode: 'TERMINAL', ...secret } as never);
    expect(html).toContain('Envío por terminal');
    for (const value of Object.values(secret)) expect(html).not.toContain(value);
  });

  it('SK Step the shop does not know: «Pagado», sin línea de entrega y sin fallar', async () => {
    const { response, html } = await show({
      ...PAID,
      deliveryMode: 'DRONE',
      deliveryStatus: 'LOST_IN_SPACE',
    });
    expect(response.status).toBe(200);
    expect(html).toContain('Pagado');
    expect(html).toMatch(/<p data-live="mode"[^>]*><\/p>/);
  });
}

function deliveredPageCases(): void {
  it('SK Delivered: dice Entregado, también si fue a domicilio', async () => {
    for (const deliveryMode of ['PICKUP', 'DELIVERY', 'TERMINAL'] as const) {
      const { html } = await show({
        status: 'PAID',
        expiresAt: null,
        deliveryMode,
        deliveryStatus: 'DELIVERED',
      });
      expect(html).toContain('Entregado');
      expect(html).toContain('Gracias por elegirnos. ¡Que disfrutes cada paso!');
      expect(html).toContain('escríbenos por WhatsApp con tu código');
    }
  });

  it('SK Paid order without the step: dice Pagado, igual que por preparar', async () => {
    const { html } = await show({ status: 'PAID', expiresAt: null });
    expect(html).toContain('Pagado');
    expect(html).toContain('El equipo te escribe por WhatsApp');
    expect(html).not.toContain('Listo para');
    expect(html).not.toContain('Entregado');
  });
}

function endStateCases(): void {
  it('SK Expired order: invita a armar el pedido otra vez y a escribir con el código', async () => {
    const { html } = await show({ status: 'EXPIRED', expiresAt: null });
    expect(html).toContain('Venció el apartado');
    expect(html).toContain('Arma tu pedido otra vez');
    expect(html).toContain('escríbenos por WhatsApp con tu código');
  });

  it('SK Rejected order: no se cobró nada y enlaza al catálogo', async () => {
    const { html } = await show({ status: 'REJECTED', expiresAt: null });
    expect(html).toContain('No pudimos apartar tus pares');
    expect(html).toContain('No se te cobró nada');
    expect(html).toMatch(/href="\/catalogo"[^>]*>\s*Ver el catálogo/);
  });
}

function requestCases(): void {
  it('SK Unknown order: 404 con un enlace al catálogo', async () => {
    const { response, html } = await open('abc', {});
    expect(response.status).toBe(404);
    expect(html).toMatch(/href="\/catalogo"[^>]*>\s*Ver el catálogo/);
  });

  it('SK Without JavaScript: el enlace Actualizar estado vuelve a pedir la misma página', async () => {
    const { html } = await show();
    expect(html).toMatch(new RegExp(`<a href="/pedido/${ID}"[^>]*>Actualizar estado</a>`));
    expect(html).toContain('data-live="status"');
    expect(html).toContain('data-status="RESERVED"');
  });

  it('SK Headers of the order page: noindex, no-store y sin referer', async () => {
    const { response, html } = await show();
    expect(response.headers.get('x-robots-tag')).toBe('noindex');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('referrer-policy')).toBe('no-referrer');
    expect(html).toContain('<meta name="robots" content="noindex">');
  });
}

function readCases(): void {
  it('la lectura lleva el X-Forwarded-For de locals.clientIp', async () => {
    const { api } = await open(ID, { orders: { [ID]: order() } }, '203.0.113.7');
    const read = api.find((request) => request.pathname === `/public/orders/${ID}`);
    expect(read?.headers['x-forwarded-for']).toBe('203.0.113.7');
  });
}

function nullLineCases(): void {
  it('una línea sin descripción no muestra null ni una talla vacía', async () => {
    const [base] = order().lines;
    const line = {
      ...base!,
      productName: 'MIA-37-BEI',
      slug: null,
      size: null,
      color: null,
      photo: null,
    };
    const { html } = await show({ lines: [line] });
    expect(html).toContain('MIA-37-BEI');
    expect(html).not.toContain('null');
    expect(html).not.toContain('Talla');
  });

  it('con la API caída responde 503 y ofrece Actualizar estado', async () => {
    const { response, html } = await open(ID, { orders: { [ID]: new Error('caída') } });
    expect(response.status).toBe(503);
    expect(html).toContain('Actualizar estado');
  });
}

describe('página del pedido: apartado', reservedCases);
describe('página del pedido: pago', whatsappCases);
describe('página del pedido: estados', stateCases);
describe('página del pedido: paso de entrega', deliveryStepCases);
describe('página del pedido: en camino y devolución', sentAndReturnedPageCases);
function refundPageCases(): void {
  const closed = { ...PAID, deliveryStatus: 'RETURNED' } as const;

  it('SK Closed with a return: con una DUE dice que su dinero está seguro y la lectura sigue', async () => {
    const { html } = await show({ ...closed, refunds: [refundOf()] });
    expect(html).toContain('Tu dinero está seguro y te lo devolvemos.');
    expect(html).toContain('data-final="false"');
    expect(html).not.toContain('tú eliges');
  });

  it('SK Returned and given back: «Te devolvimos Bs 280,00 el 17/12.», el agradecimiento y la lectura cierra', async () => {
    const refunds = [refundOf(28000, '2026-12-17T15:00:00Z')];
    const { html } = await show({ ...closed, refunds });
    expect(html).toContain('Te devolvimos Bs 280,00 el 17/12.');
    expect(html).toContain('Gracias por tu confianza. Aquí estamos cuando quieras tu próximo par.');
    expect(html).toContain('data-final="true"');
  });

  it('SK Delivered order: entregado con un par devuelto dice «Entregado» y «Te devolvimos…»', async () => {
    const refunds = [refundOf(20000, '2026-12-18T15:00:00Z')];
    const { html } = await show({ ...PAID, deliveryStatus: 'DELIVERED', refunds });
    expect(html).toContain('Entregado');
    expect(html).toContain('Te devolvimos Bs 200,00 el 18/12.');
  });
}

function refundClosedPageCases(): void {
  it('SK Cancelled with a payment: dice «Cancelado» y su dinero seguro, sin «No se te cobró nada»', async () => {
    const { html } = await show({ status: 'CANCELLED', expiresAt: null, refunds: [refundOf()] });
    expect(html).toContain('Cancelado');
    expect(html).toContain('Tu dinero está seguro y te lo devolvemos.');
    expect(html).toContain('data-final="false"');
  });

  it('SK Rejected with a payment: no dice que no se cobró nada', async () => {
    const { html } = await show({ status: 'REJECTED', expiresAt: null, refunds: [refundOf()] });
    expect(html).toContain('Tu dinero está seguro y te lo devolvemos.');
    expect(html).not.toContain('No se te cobró nada');
  });

  it('SK One pair goes, the other is given back: «En camino» y después «Además…» en otro párrafo', async () => {
    const sent = { ...PAID, deliveryMode: 'DELIVERY', deliveryStatus: 'SENT' } as const;
    const { html } = await show({ ...sent, refunds: [refundOf()] });
    expect(html).toContain('En camino');
    expect(html).toContain('El viaje lo pagas al recibirlo.');
    expect(html).toMatch(/<p[^>]*>\s*Además, tenemos dinero para devolverte en este pedido\./);
  });

  it('SK Closed with a return: sin `next` no pinta un párrafo vacío', async () => {
    const refunds = [refundOf(28000, '2026-12-17T15:00:00Z')];
    const { html } = await show({ ...PAID, deliveryStatus: 'RETURNED', refunds });
    expect(html).not.toMatch(/<p class="text-muted">\s*<\/p>/);
  });
}

describe('página del pedido: modalidad', modeLineCases);
describe('página del pedido: devoluciones', refundPageCases);
describe('página del pedido: devoluciones en cancelado y rechazado', refundClosedPageCases);
describe('página del pedido: entregado', deliveredPageCases);
describe('página del pedido: vencido y rechazado', endStateCases);
describe('página del pedido: lectura', readCases);
describe('página del pedido: línea sin descripción', nullLineCases);
describe('página del pedido: petición', requestCases);

function linkCases(): void {
  it('SK Link opened by the team: la página abre por el código de enlace, sin sesión', async () => {
    const { response } = await visit(LINK, byLink({}, { account: null }));
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('A-0012');
  });

  it('el enlace del mensaje sale del origen público de la tienda, no de la petición', async () => {
    vi.stubEnv('SITE_URL', 'https://tienda.example.bo');
    const { html } = await show();
    const href = /href="([^"]+)"[^>]*>\s*Pagar por WhatsApp/.exec(html)?.[1] ?? '';
    const text = decodeURIComponent(new URL(href.replaceAll('&amp;', '&')).search.slice(6));
    expect(text).toContain('Ver pedido: https://tienda.example.bo/pedido/7K3M9QX2AB\n');
  });
}

function liveBlockCases(): void {
  it('SK Without JavaScript: el texto de actualización va vacío y la dirección de los avisos en el HTML', async () => {
    const { html } = await show();
    expect(html).toMatch(/<p data-live-note data-live-url="\/pedido\/[^"]+\/vivo"[^>]*><\/p>/);
    expect(html).toContain(`data-live-url="/pedido/${ID}/vivo"`);
    expect(html).toContain('data-live="mode"');
    expect(html).toContain('data-final="false"');
    expect(html).not.toContain('Esta página se actualiza sola');
  });

  it('SK Delivered order: data-final es true y ninguno de los dos textos viene en el HTML', async () => {
    const { html } = await show({ status: 'PAID', expiresAt: null, deliveryStatus: 'DELIVERED' });
    expect(html).toContain('data-final="true"');
    expect(html).not.toContain('Esta página se actualiza sola');
    expect(html).not.toContain('Sin conexión');
  });

  it('la dirección de los avisos usa lo que trae la dirección, código de enlace o id', async () => {
    const { response } = await visit(LINK, byLink({}));
    expect(await response.text()).toContain(`data-live-url="/pedido/${LINK}/vivo"`);
  });
}

async function addedPage(link: 'MINE' | 'AVAILABLE' | 'NONE', extra: ApiWorld = {}, query = '') {
  const world = byLink({ [ID]: link }, extra);
  const seen = await visit(LINK, world, { cookies: SESSION, query });
  const html = await seen.response.text();
  return { ...seen, html, text: visibleText(html) };
}

function addCases(): void {
  it('SK Order made on another phone: ofrece «Agregar a mi cuenta» y la consulta lleva el id leído', async () => {
    const { api, response, text } = await addedPage('AVAILABLE');
    expect(response.status).toBe(200);
    expect(text).toContain('Agregar a mi cuenta');
    expect(callsTo(api, 'GET', `/customer/orders/${ID}/account-link`)).toHaveLength(1);
    expect(text.indexOf('Pagar por WhatsApp')).toBeLessThan(text.indexOf('Agregar a mi cuenta'));
  });

  it('SK Order made on another phone: tocar el botón agrega el pedido con su id y vuelve a la página', async () => {
    const { response, api } = await visit(LINK, byLink({ [ID]: 'AVAILABLE' }), {
      method: 'POST',
      cookies: SESSION,
    });
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe(`/pedido/${LINK}`);
    const [claim] = callsTo(api, 'POST', '/customer/orders/claim');
    expect(claim?.body).toEqual({ orderId: ID });
  });
}

function mineCases(): void {
  it('SK Order already in my account: dice que está en tu cuenta, con Mis pedidos y sin botón', async () => {
    const { text, html } = await addedPage('MINE');
    expect(text).toContain('Este pedido está en tu cuenta');
    expect(text).toContain('Mis pedidos');
    expect(html).toContain('href="/cuenta/pedidos"');
    expect(text).not.toContain('Agregar a mi cuenta');
  });
}

function otherCases(): void {
  it('SK Only opening the link: abrirlo con sesión no llama a claim', async () => {
    const { api } = await addedPage('AVAILABLE');
    expect(callsTo(api, 'POST', '/customer/orders/claim')).toHaveLength(0);
  });

  it('SK Order of another account: ve el pedido sin nada sobre la cuenta', async () => {
    const { text } = await addedPage('NONE');
    expect(text).toContain('A-0012');
    expect(text).not.toContain('Agregar a mi cuenta');
    expect(text).not.toContain('Este pedido está en tu cuenta');
  });

  it('SK Account service unavailable: la API no responde y la página muestra el pedido sin el botón', async () => {
    const path = `GET /customer/orders/${ID}/account-link`;
    const { text, response } = await addedPage('AVAILABLE', {
      accountReplies: { [path]: { status: 0 } },
    });
    expect(response.status).toBe(200);
    expect(text).toContain('A-0012');
    expect(text).not.toContain('Agregar a mi cuenta');
  });

  it('sin sesión no pregunta a la API de cuentas', async () => {
    const { api } = await visit(LINK, byLink({ [ID]: 'AVAILABLE' }, { account: null }));
    expect(api.some((request) => request.pathname.endsWith('/account-link'))).toBe(false);
  });
}

function noticeCases(): void {
  it('un aviso de otro tipo en la dirección no se muestra', async () => {
    const { text } = await addedPage('NONE', {}, '?aviso=sesion-vencida');
    expect(text).not.toContain('Tu sesión venció');
  });
}

function failedAddCases(): void {
  it('SK Added by another account meanwhile: vuelve con el aviso y la página lo dice', async () => {
    const accountReplies = { 'POST /customer/orders/claim': { status: 404 } };
    const posted = await visit(LINK, byLink({ [ID]: 'NONE' }, { accountReplies }), {
      method: 'POST',
      cookies: SESSION,
    });
    expect(posted.response.headers.get('location')).toBe(
      `/pedido/${LINK}?aviso=pedido-no-agregado`
    );
    const { text } = await addedPage('NONE', {}, '?aviso=pedido-no-agregado');
    expect(text).toContain('No pudimos agregar este pedido');
  });
}

function expiredAddCases(): void {
  it('SK Session expired while adding: va a entrar y vuelve a este pedido, y sigue el botón', async () => {
    const accountReplies = { 'POST /customer/orders/claim': { status: 401 } };
    const posted = await visit(LINK, byLink({ [ID]: 'AVAILABLE' }, { accountReplies }), {
      method: 'POST',
      cookies: SESSION,
    });
    expect(posted.response.headers.get('location')).toBe(
      `/cuenta/entrar?volver=/pedido/${LINK}&aviso=sesion-vencida`
    );
    expect(cookieNamed(posted.cookies, 'cuenta')?.flags.join(' ')).toMatch(
      /Max-Age=0|Expires=Thu, 01 Jan 1970/i
    );
    expect((await addedPage('AVAILABLE')).text).toContain('Agregar a mi cuenta');
  });
}

describe('página del pedido: enlace corto', linkCases);
describe('página del pedido: bloques en vivo', liveBlockCases);
describe('página del pedido: agregar a mi cuenta', addCases);
describe('página del pedido: casos sin botón', otherCases);
describe('página del pedido: agregar falla', failedAddCases);
describe('página del pedido: avisos', noticeCases);
describe('página del pedido: ya en mi cuenta', mineCases);
describe('página del pedido: sesión vencida al agregar', expiredAddCases);
