import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readCart, writeCart, type CartLine } from '../lib/cart';
import type { CheckoutRules } from '../lib/checkout-rules';
import type { Product } from '../lib/catalog';
import { FALLBACK_SETTINGS } from '../lib/settings';
import { detail, stubApi, type ApiWorld } from '../test/api-stub';
import { cookieHeader, cookieNamed, setCookies } from '../test/cookies';
import { testLocals } from '../test/locals';
import Carrito from './carrito.astro';

afterEach(() => vi.unstubAllGlobals());

const RULES: CheckoutRules = { maxPairs: 2, maxLines: 5, holdSeconds: 1800 };
const variant = (
  sku: string,
  size: string,
  availability: 'in_stock' | 'out',
  price = '280.00'
) => ({
  size,
  color: 'Beige',
  sku,
  price,
  availability,
});
const SANDALIA: Product = detail({
  slug: 'sandalia-mia',
  name: 'Sandalia Mia',
  variants: [variant('MIA-37-BEI', '37', 'in_stock'), variant('MIA-38-BEI', '38', 'out')],
});
const line = (sku = 'MIA-37-BEI', units = 1): CartLine => ({ slug: 'sandalia-mia', sku, units });

interface Sent {
  response: Response;
  cookies: string[];
}

async function send(request: Request, world: ApiWorld): Promise<Sent> {
  stubApi({ settings: FALLBACK_SETTINGS, product: SANDALIA, rules: RULES, ...world });
  const container = await AstroContainer.create();
  const response = await container.renderToResponse(Carrito, { request, locals: testLocals() });
  return { response, cookies: setCookies(response) };
}

const headers = (lines: CartLine[], extra: Record<string, string> = {}) => ({
  cookie: cookieHeader({ ...(lines.length ? { carrito: writeCart(lines) } : {}), ...extra }),
});

const post = (fields: Record<string, string>, lines: CartLine[] = [], world: ApiWorld = {}) =>
  send(
    new Request('https://tienda.test/carrito', {
      method: 'POST',
      headers: headers(lines),
      body: new URLSearchParams(fields),
    }),
    world
  );

const get = (lines: CartLine[] = [], world: ApiWorld = {}, extra: Record<string, string> = {}) =>
  send(new Request('https://tienda.test/carrito', { headers: headers(lines, extra) }), world);

const cartAfter = ({ cookies }: Sent): CartLine[] =>
  readCart(cookieNamed(cookies, 'carrito')?.value);
const noticeAfter = ({ cookies }: Sent): string =>
  cookieNamed(cookies, 'carrito_aviso')?.value ?? '';

const add = { accion: 'agregar', slug: 'sandalia-mia', sku: 'MIA-37-BEI' };

function addCases(): void {
  it('SC Add without JavaScript: 303 a /carrito, la cookie y el aviso', async () => {
    const sent = await post(add);
    expect(sent.response.status).toBe(303);
    expect(sent.response.headers.get('location')).toBe('/carrito');
    expect(cartAfter(sent)).toEqual([line()]);
    expect(noticeAfter(sent)).toContain('Agregaste Sandalia Mia, talla 37, beige');
    const flags = cookieNamed(sent.cookies, 'carrito')?.flags.join(' ') ?? '';
    expect(flags).toMatch(/HttpOnly/i);
    expect(flags).toMatch(/SameSite=Lax/i);
  });

  it('el contenedor no pone Set-Cookie en la respuesta', async () => {
    const sent = await post(add);
    expect(sent.response.headers.get('set-cookie')).toBeNull();
  });
}

function limitCases(): void {
  it('SC Sold-out variant posted by hand: no cambia y explica que está agotada', async () => {
    const sent = await post({ ...add, sku: 'MIA-38-BEI' }, [line()]);
    expect(cartAfter(sent)).toEqual([line()]);
    expect(noticeAfter(sent)).toContain('agotada');
  });

  it('SC Third pair: no cambia y dice el tope', async () => {
    const sent = await post(add, [line('MIA-37-BEI', 2)]);
    expect(cartAfter(sent)).toEqual([line('MIA-37-BEI', 2)]);
    expect(noticeAfter(sent)).toContain('Puedes apartar hasta 2 pares por pedido');
  });

  it('SC Rules unavailable: no cambia y ofrece reintentar', async () => {
    const sent = await post(add, [], { rules: new Error('caída') });
    expect(cartAfter(sent)).toEqual([]);
    expect(noticeAfter(sent)).toContain('retry');
    const page = await get([], { rules: new Error('caída') }, { carrito_aviso: noticeAfter(sent) });
    expect(await page.response.text()).toContain('Reintentar');
  });
}

function changeCases(): void {
  it('SC Remove a line: vuelve sin esa línea y el aviso dice qué se quitó', async () => {
    const sent = await post({ accion: 'quitar', sku: 'MIA-37-BEI' }, [line()]);
    expect(sent.response.status).toBe(303);
    expect(cartAfter(sent)).toEqual([]);
    expect(noticeAfter(sent)).toContain('Quitaste Sandalia Mia, talla 37, beige');
  });

  it('SC Back button after a change: cambiar responde 303, no un formulario', async () => {
    const sent = await post({ accion: 'cambiar', sku: 'MIA-37-BEI', unidades: '2' }, [line()]);
    expect(sent.response.status).toBe(303);
    expect(cartAfter(sent)).toEqual([line('MIA-37-BEI', 2)]);
  });

  it('cambiar a 0 quita la línea y por encima del tope no cambia', async () => {
    const zero = await post({ accion: 'cambiar', sku: 'MIA-37-BEI', unidades: '0' }, [line()]);
    expect(cartAfter(zero)).toEqual([]);
    const over = await post({ accion: 'cambiar', sku: 'MIA-37-BEI', unidades: '3' }, [line()]);
    expect(cartAfter(over)).toEqual([line()]);
    expect(noticeAfter(over)).toContain('hasta 2 pares');
  });
}

function listCases(): void {
  it('SC Price changed since adding: precio y total de ahora', async () => {
    const product = { ...SANDALIA, variants: [variant('MIA-37-BEI', '37', 'in_stock', '300.00')] };
    const html = await (await get([line()], { product })).response.text();
    expect(html).toContain('Bs 300,00');
    expect(html).toContain('Total: <strong>Bs 300,00</strong>');
  });

  it('SC Product unpublished: la línea desaparece con un aviso', async () => {
    const sent = await get([line()], { product: null });
    const html = await sent.response.text();
    expect(html).toContain('ya no está disponible');
    expect(html).toContain('Tu carrito está vacío');
    expect(cartAfter(sent)).toEqual([]);
  });

  it('SC Line sold out: dice Agotada y ofrece Quitar', async () => {
    const html = await (await get([line('MIA-38-BEI')])).response.text();
    expect(html).toContain('Agotada');
    expect(html).toContain('aria-label="Quitar Sandalia Mia, talla 38, beige"');
  });
}

function emptyCases(): void {
  it('SC Empty after ordering: catálogo y Ver tu pedido', async () => {
    const html = await (await get([], {}, { ultimo_pedido: 'abc-123' })).response.text();
    expect(html).toContain('href="/catalogo"');
    expect(html).toContain('href="/pedido/abc-123"');
    expect(html).toContain('Ver tu pedido');
  });

  it('sin pedido anterior no ofrece Ver tu pedido', async () => {
    expect(await (await get()).response.text()).not.toContain('Ver tu pedido');
  });

  it('SC Not indexed: noindex, X-Robots-Tag y no-store', async () => {
    const { response } = await get([line()]);
    expect(response.headers.get('x-robots-tag')).toBe('noindex');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.text()).toContain('<meta name="robots" content="noindex">');
  });

  it('lee y borra el aviso', async () => {
    const notice = JSON.stringify({ kind: 'info', text: 'Agregaste algo' });
    const sent = await get([line()], {}, { carrito_aviso: notice });
    expect(await sent.response.text()).toContain('Agregaste algo');
    expect(cookieNamed(sent.cookies, 'carrito_aviso')?.value).toBe('deleted');
  });
}

describe('agregar', addCases);
describe('límites', limitCases);
describe('cambiar y quitar', changeCases);
describe('la lista', listCases);
describe('vacío y robots', emptyCases);
