import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PublicOrder } from '../lib/orders';
import { account, stubApi, withWhatsapp, type ApiWorld } from '../test/api-stub';
import { callsTo } from '../test/account-harness';
import { RULES, SANDALIA, cartAfter, get, line, post } from '../test/cart-harness';
import { cookieHeader, cookieNamed } from '../test/cookies';
import { testLocals } from '../test/locals';
import Pedido from './pedido/[id].astro';

afterEach(() => vi.unstubAllGlobals());

const ID = '3f6c0a52-0000-4000-8000-000000000012';
const SESSION = { cuenta: 'abc' };
const ORDER: PublicOrder = {
  id: ID,
  code: 'A-0012',
  linkCode: '7K3M9QX2AB',
  status: 'RESERVED',
  deliveryMode: 'PICKUP',
  totalCents: 28000,
  expiresAt: '2026-12-08T19:40:00.000Z',
  createdAt: '2026-12-08T19:10:00.000Z',
  lines: [],
};
const FORM = {
  accion: 'confirmar',
  clave: 'clave-0000-1111',
  nombre: 'Ana',
  whatsapp: '7123 4567',
  modalidad: 'PICKUP',
};
const world = (over: ApiWorld = {}): ApiWorld => ({
  account: account(),
  savedCart: [line()],
  product: SANDALIA,
  rules: RULES,
  placeOrder: { status: 201, body: ORDER },
  ...over,
});
const confirm = (over: ApiWorld = {}, form = FORM) =>
  post(form, [line()], world(over), {}, SESSION);

async function openOrder(cookies: Record<string, string> = {}): Promise<string> {
  stubApi({ settings: withWhatsapp(), orders: { [ORDER.linkCode]: ORDER } });
  const container = await AstroContainer.create();
  const response = await container.renderToResponse(Pedido, {
    params: { id: ORDER.linkCode },
    request: new Request(`https://tienda.test/pedido/${ORDER.linkCode}`, {
      headers: { cookie: cookieHeader(cookies) },
    }),
    locals: testLocals(),
  });
  return response.text();
}

function formCases(): void {
  it('SK Form with the account data: el formulario llega con «Ana» y 7123 4567', async () => {
    const html = await (await get([line()], world(), SESSION)).response.text();
    expect(html).toContain('value="Ana"');
    expect(html).toContain('value="7123 4567"');
  });

  it('SAP Buying with an incomplete profile: llega vacío y el pedido usa lo que ella escribe', async () => {
    const empty = account({ name: null, phone: null, profileComplete: false });
    const html = await (await get([line()], world({ account: empty }), SESSION)).response.text();
    expect(html).not.toContain('value="Ana"');
    const sent = await confirm({ account: empty }, { ...FORM, nombre: 'Rosa' });
    const [request] = callsTo(sent.api, 'POST', '/public/orders');
    expect((request?.body as { customer: { name: string } }).customer.name).toBe('Rosa');
    expect(sent.response.status).toBe(303);
  });
}

function sessionOrderCases(): void {
  it('SK Order sent with the session: la API recibe la cookie de sesión', async () => {
    const sent = await confirm();
    const [request] = callsTo(sent.api, 'POST', '/public/orders');
    expect(request?.headers['cookie']).toBe('clic_customer_sid=abc');
  });

  it('SC Confirm with a session: vacía el carrito de la cuenta y el de la cookie', async () => {
    const sent = await confirm();
    const [put] = callsTo(sent.api, 'PUT', '/customer/cart');
    expect(put?.body).toEqual({ lines: [] });
    expect(cartAfter(sent)).toEqual([]);
    expect(cookieNamed(sent.cookies, 'carrito')?.value).toBe('deleted');
  });

  it('si vaciar el carrito de la cuenta falla, el pedido sigue igual', async () => {
    const accountReplies = { 'PUT /customer/cart': { status: 0 } };
    const sent = await confirm({ accountReplies });
    expect(sent.response.status).toBe(303);
    expect(sent.response.headers.get('location')).toBe('/pedido/7K3M9QX2AB');
  });
}

function capCases(): void {
  it('SK Account pair cap reached: el texto con maxPairs y conserva lo escrito y el carrito', async () => {
    const body = { statusCode: 409, error: 'ACCOUNT_PAIR_LIMIT_EXCEEDED' };
    const sent = await confirm({ placeOrder: { status: 409, body } });
    const html = await sent.response.text();
    expect(html).toContain(
      'Tu cuenta ya tiene el máximo de 2 pares apartados a la vez. Paga o espera a que venzan, o escríbenos por WhatsApp'
    );
    expect(html).toContain('value="Ana"');
    expect(html).toContain('value="clave-0000-1111"');
    expect(cookieNamed(sent.cookies, 'carrito')?.value).not.toBe('deleted');
  });
}

function inviteCases(): void {
  it('SK Invitation on the order page: el bloque y el enlace con volver', async () => {
    const html = await openOrder();
    expect(html).toContain('Crea tu cuenta y guarda tus pedidos');
    expect(html).toContain(`href="/cuenta/crear?volver=/pedido/${ORDER.linkCode}"`);
  });

  it('la invitación va después de la acción principal en /carrito', async () => {
    const html = await (await get([line()], world())).response.text();
    expect(html.indexOf('Confirmar pedido')).toBeGreaterThan(-1);
    expect(html.indexOf('Crea tu cuenta y guarda tus pedidos')).toBeGreaterThan(
      html.indexOf('Confirmar pedido')
    );
    expect(html).toContain('href="/cuenta/crear?volver=/carrito"');
  });

  it('SK Signed in: con sesión no se muestra en /carrito ni en el pedido', async () => {
    const cart = await (await get([line()], world(), SESSION)).response.text();
    expect(cart).not.toContain('Crea tu cuenta y guarda tus pedidos');
    expect(await openOrder(SESSION)).not.toContain('Crea tu cuenta y guarda tus pedidos');
  });
}

describe('formulario de confirmar con cuenta', formCases);
describe('pedido con sesión', sessionOrderCases);
describe('tope por cuenta', capCases);
describe('invitación a crear la cuenta', inviteCases);
