import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PublicOrder } from '../lib/orders';
import { RULES, SANDALIA, cartAfter, get, line, post, type Sent } from '../test/cart-harness';
import { cookieNamed } from '../test/cookies';

afterEach(() => vi.unstubAllGlobals());

const order = (status: PublicOrder['status'] = 'RESERVED'): PublicOrder => ({
  id: '3f6c0a52-0000-4000-8000-000000000012',
  code: 'A-0012',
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
  it('SK Reserved order: 303 al pedido, ultimo_pedido y carrito vacío', async () => {
    const sent = await confirm('RESERVED');
    expect(sent.response.status).toBe(303);
    expect(sent.response.headers.get('location')).toBe(`/pedido/${order().id}`);
    const last = cookieNamed(sent.cookies, 'ultimo_pedido');
    expect(last?.value).toBe(order().id);
    expect(last?.flags.join(' ')).toMatch(/HttpOnly/i);
    expect(cartAfter(sent)).toEqual([]);
  });

  it('un 202 con el pedido apartándose también vacía el carrito', async () => {
    const sent = await confirm('RESERVING');
    expect(sent.response.status).toBe(303);
    expect(cartAfter(sent)).toEqual([]);
    expect(cookieNamed(sent.cookies, 'ultimo_pedido')?.value).toBe(order().id);
  });

  it('SK Order without stock: REJECTED lleva al pedido y conserva el carrito', async () => {
    const sent = await confirm('REJECTED');
    expect(sent.response.status).toBe(303);
    expect(sent.response.headers.get('location')).toBe(`/pedido/${order().id}`);
    expect(cookieNamed(sent.cookies, 'ultimo_pedido')?.value).toBe(order().id);
    expect(cookieNamed(sent.cookies, 'carrito')).toBeUndefined();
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
describe('IP de la clienta', ipCases);
