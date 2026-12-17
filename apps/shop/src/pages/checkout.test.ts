import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PublicOrder } from '../lib/orders';
import { RULES, SANDALIA, cartAfter, get, line, post, type Sent } from '../test/cart-harness';
import { withWhatsapp, type ApiWorld } from '../test/api-stub';
import { cookieNamed } from '../test/cookies';
import { readRecent } from '../lib/recent-orders';

afterEach(() => vi.unstubAllGlobals());

const order = (status: PublicOrder['status'] = 'RESERVED'): PublicOrder => ({
  id: '3f6c0a52-0000-4000-8000-000000000012',
  code: 'A-0012',
  linkCode: '7K3M9QX2AB',
  status,
  deliveryMode: 'PICKUP',
  totalCents: 28000,
  expiresAt: '2026-12-08T19:40:00.000Z',
  createdAt: '2026-12-08T19:10:00.000Z',
  lines: [],
});

const FORM = {
  accion: 'confirmar',
  clave: 'clave-0000-1111',
  nombre: 'Ana',
  whatsapp: '7123 4567',
  modalidad: 'PICKUP',
};
const WORLD = { product: SANDALIA, rules: RULES };
const confirm = (
  status: PublicOrder['status'] = 'RESERVED',
  fields: Record<string, string> = {},
  locals = {}
) =>
  post(
    { ...FORM, ...fields },
    [line()],
    {
      ...WORLD,
      placeOrder: { status: status === 'RESERVING' ? 202 : 201, body: order(status) },
    },
    locals
  );
const recentAfter = ({ cookies }: Sent): string[] =>
  readRecent(cookieNamed(cookies, 'ultimo_pedido')?.value, Date.now());
const placed = ({ api }: Sent) => api.filter((request) => request.pathname === '/public/orders');

function confirmCases(): void {
  it('SK Confirm a cart: cuerpo, clave, IP y ref', async () => {
    const sent = await confirm('RESERVED', {}, { ref: 'live-nov', clientIp: '203.0.113.7' });
    const [request] = placed(sent);
    expect(request?.body).toEqual({
      customer: { phone: '+59171234567', name: 'Ana' },
      lines: [{ sku: 'MIA-37-BEI', units: 1 }],
      deliveryMode: 'PICKUP',
      ref: 'live-nov',
    });
    expect(request?.headers['idempotency-key']).toBe('clave-0000-1111');
    expect(request?.headers['x-forwarded-for']).toBe('203.0.113.7');
  });
}

function formCases(): void {
  it('SK What she reads before confirming: 30 minutos y pago por WhatsApp', async () => {
    const html = await (await get([line()], WORLD)).response.text();
    expect(html).toContain('quedan apartados 30 minutos');
    expect(html).toContain('El pago se hace por WhatsApp');
    expect(html).toContain('name="clave"');
    expect(html).toContain('Confirmar pedido');
  });

  it('SK Not a Bolivian mobile number: error junto al campo y sin llamar a la API', async () => {
    const sent = await confirm('RESERVED', { whatsapp: '12345' });
    expect(placed(sent)).toHaveLength(0);
    const html = await sent.response.text();
    expect(html).toContain('Escribe tu WhatsApp de 8 dígitos');
    expect(html).toContain('value="Ana"');
    expect(html).toContain('value="clave-0000-1111"');
  });
}

function outcomeCases(): void {
  it('SK Reserved order: 303 al código de enlace, ultimo_pedido y carrito vacío', async () => {
    const sent = await confirm('RESERVED');
    expect(sent.response.status).toBe(303);
    expect(sent.response.headers.get('location')).toBe('/pedido/7K3M9QX2AB');
    const last = cookieNamed(sent.cookies, 'ultimo_pedido');
    expect(readRecent(last?.value, Date.now())).toEqual([order().id]);
    expect(last?.flags.join(' ')).toContain('Max-Age=2592000');
    expect(last?.flags.join(' ')).toMatch(/HttpOnly/i);
    expect(cartAfter(sent)).toEqual([]);
  });

  it('un 202 con el pedido apartándose también vacía el carrito', async () => {
    const sent = await confirm('RESERVING');
    expect(sent.response.status).toBe(303);
    expect(cartAfter(sent)).toEqual([]);
    expect(recentAfter(sent)).toEqual([order().id]);
  });

  it('SK Order without stock: REJECTED lleva al pedido y conserva el carrito', async () => {
    const sent = await confirm('REJECTED');
    expect(sent.response.status).toBe(303);
    expect(sent.response.headers.get('location')).toBe('/pedido/7K3M9QX2AB');
    expect(recentAfter(sent)).toEqual([order().id]);
    expect(cookieNamed(sent.cookies, 'carrito')).toBeUndefined();
  });
}

function secondOrderCases(): void {
  it('SK Second order from the same browser: la cookie recuerda los dos, primero el nuevo', async () => {
    const before = '9a8b7c6d-0000-4000-8000-000000000001';
    const world = { ...WORLD, placeOrder: { status: 201, body: order() } };
    const sent = await post(FORM, [line()], world, {}, { ultimo_pedido: before });
    expect(recentAfter(sent)).toEqual([order().id, before]);
  });
}

function ipCases(): void {
  it('SK Two customers behind the store server: cada una con su IP', async () => {
    const first = await confirm('RESERVED', {}, { clientIp: '203.0.113.7' });
    const second = await confirm('RESERVED', {}, { clientIp: '198.51.100.20' });
    expect(placed(first)[0]?.headers['x-forwarded-for']).toBe('203.0.113.7');
    expect(placed(second)[0]?.headers['x-forwarded-for']).toBe('198.51.100.20');
  });

  it('SK Unknown IP: sin clientIp la API no recibe X-Forwarded-For', async () => {
    const sent = await confirm('RESERVED', {}, { clientIp: null });
    expect(placed(sent)[0]?.headers).not.toHaveProperty('x-forwarded-for');
  });

  it('SC Line sold out: el botón de confirmar explica que hay que quitarla', async () => {
    const html = await (await get([line('MIA-38-BEI')], WORLD)).response.text();
    expect(html).toContain('Quita las líneas agotadas');
    expect(html).toMatch(/<button[^>]*disabled[^>]*>\s*Confirmar pedido/);
  });
}

describe('confirmar', confirmCases);
describe('el formulario', formCases);
describe('resultado del pedido', outcomeCases);
describe('segundo pedido', secondOrderCases);
describe('IP de la clienta', ipCases);

const fail = (placeOrder: ApiWorld['placeOrder'], world: ApiWorld = {}) =>
  post(FORM, [line()], { ...WORLD, placeOrder, ...world });
const rejection = (status: number, error: string, issues?: unknown) => ({
  status,
  body: { statusCode: status, error, message: error, issues },
});
const html = async (sent: Sent): Promise<string> => sent.response.text();

function fieldErrorCases(): void {
  it('SK Error on a line: el mensaje junto a la línea y el formulario conserva lo escrito', async () => {
    const issue = { field: 'lines[0].sku', message: 'Ese producto ya no existe' };
    const page = await html(await fail(rejection(422, 'FIELD_VALIDATION', [issue])));
    expect(page).toContain('Ese producto ya no existe');
    expect(page).toContain('value="Ana"');
    expect(page).toContain('value="7123 4567"');
    expect(page).toContain('value="clave-0000-1111"');
  });

  it('un 422 de customer.* va junto a su campo', async () => {
    const issue = { field: 'customer.name', message: 'El nombre es muy largo' };
    const page = await html(await fail(rejection(422, 'FIELD_VALIDATION', [issue])));
    expect(page).toContain('id="nombre-error"');
    expect(page).toContain('El nombre es muy largo');
  });
}

function downCases(): void {
  it('SK API down: dice que no se pudo confirmar, ofrece Reintentar y conserva lo escrito', async () => {
    const sent = await fail(new Error('caída'));
    const page = await html(sent);
    expect(page).toContain('No pudimos confirmar tu pedido');
    expect(page).toContain('Reintentar');
    expect(page).toContain('value="Ana"');
    expect(cookieNamed(sent.cookies, 'ultimo_pedido')).toBeUndefined();
  });

  it('otro 4xx o un 5xx también dan «No pudimos confirmar tu pedido» con Reintentar', async () => {
    for (const status of [400, 500]) {
      const page = await html(await fail(rejection(status, 'X')));
      expect(page).toContain('No pudimos confirmar tu pedido');
      expect(page).toContain('Reintentar');
    }
  });
}

function limitCases(): void {
  it('SK Pair cap reached: el tope por número con maxPairs y lo escrito', async () => {
    const page = await html(await fail(rejection(409, 'PAIR_LIMIT_EXCEEDED')));
    expect(page).toContain(
      'Este número ya tiene el máximo de 2 pares apartados a la vez. Intenta más tarde o escríbenos por WhatsApp'
    );
    expect(page).toContain('value="Ana"');
    expect(page).toContain('value="clave-0000-1111"');
  });

  it('SK Shop busy: el mensaje, el enlace al chat y lo escrito', async () => {
    const page = await html(
      await fail(rejection(409, 'WEB_HOLD_LIMIT_REACHED'), { settings: withWhatsapp() })
    );
    expect(page).toContain(
      'Hay muchos pedidos en este momento. Intenta en unos minutos o escríbenos por WhatsApp'
    );
    expect(page).toContain('href="https://wa.me/59171234567"');
    expect(page).toContain('value="Ana"');
  });
}

function chatCases(): void {
  it('sin número de WhatsApp el enlace va a Contacto', async () => {
    const page = await html(await fail(rejection(409, 'WEB_HOLD_LIMIT_REACHED')));
    expect(page).toContain('href="/contacto"');
  });

  it('SK Too many orders from the same place: 429', async () => {
    const page = await html(await fail(rejection(429, 'THROTTLED')));
    expect(page).toContain('Hiciste varios pedidos seguidos. Intenta de nuevo en unos minutos');
    expect(page).toContain('value="Ana"');
  });
}

function keyCases(): void {
  it('SK Key used with another cart: pide revisar y confirma con una clave nueva', async () => {
    const page = await html(await fail(rejection(409, 'ORDER_IDEMPOTENCY_CONFLICT')));
    expect(page).toContain('Tu carrito cambió. Revisa tu pedido y confirma otra vez');
    expect(page).not.toContain('value="clave-0000-1111"');
    expect(page).toContain('name="clave"');
    expect(page).toContain('value="Ana"');
  });

  it('SK Retry after the API did not answer: el formulario trae la misma clave y se reenvía', async () => {
    const failed = await html(await fail(new Error('caída')));
    expect(failed).toContain('value="clave-0000-1111"');
    const retry = await confirm('RESERVED');
    expect(placed(retry)[0]?.headers['idempotency-key']).toBe('clave-0000-1111');
  });

  it('SK Double tap: dos envíos con la misma clave llevan al mismo pedido', async () => {
    const [first, second] = [await confirm('RESERVED'), await confirm('RESERVED')];
    expect(placed(first)[0]?.headers['idempotency-key']).toBe('clave-0000-1111');
    expect(placed(second)[0]?.headers['idempotency-key']).toBe('clave-0000-1111');
    expect(first.response.headers.get('location')).toBe(second.response.headers.get('location'));
    const form = await html(await get([line()], WORLD));
    expect(form).toContain('data-submit-once');
  });
}

describe('errores de campos', fieldErrorCases);
describe('la API no responde', downCases);
describe('límites', limitCases);
describe('enlace al chat', chatCases);
describe('una sola clave', keyCases);
