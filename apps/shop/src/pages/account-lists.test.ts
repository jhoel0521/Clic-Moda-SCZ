import { afterEach, describe, expect, it, vi } from 'vitest';
import { account, card } from '../test/api-stub';
import { callsTo, visibleText, visit, type Visit } from '../test/account-harness';
import type { PublicOrder } from '../lib/orders';
import Deseos from './cuenta/deseos.astro';
import Pedidos from './cuenta/pedidos.astro';

afterEach(() => vi.unstubAllGlobals());

const COOKIES = { cuenta: 'abc' };
const order = (n: number, over: Partial<PublicOrder> = {}): PublicOrder => ({
  id: `0a1b2c3d-0000-4000-8000-${String(n).padStart(12, '0')}`,
  code: `A-${String(n).padStart(4, '0')}`,
  linkCode: `7K3M9QX2${String(n % 100).padStart(2, '0')}`,
  status: 'RESERVED',
  deliveryMode: 'PICKUP',
  totalCents: 28000,
  expiresAt: '2026-12-08T22:30:00Z',
  createdAt: '2026-12-08T20:00:00Z',
  lines: [],
  ...over,
});
const open = (page: typeof Pedidos, path: string, options: Visit = {}) =>
  visit(page, path, { cookies: COOKIES, world: { account: account() }, ...options });

function ordersCases(): void {
  it('SAP Order in the list: código, estado en palabras, total y enlace al pedido', async () => {
    const accountOrders = [order(12, { code: 'A-0012' })];
    const html = await (
      await open(Pedidos, '/cuenta/pedidos', { world: { account: account(), accountOrders } })
    ).text();
    expect(visibleText(html)).toContain('A-0012');
    expect(visibleText(html)).toContain('Apartado');
    expect(visibleText(html)).toContain('Bs 280,00');
    expect(html).toContain(`href="/pedido/${accountOrders[0]!.linkCode}"`);
  });
}

function deliveredListCases(): void {
  it('SAP Delivered order in the list: el pedido pagado y entregado dice Entregado', async () => {
    const accountOrders = [
      order(13, { code: 'A-0013', status: 'PAID', expiresAt: null, deliveryStatus: 'DELIVERED' }),
    ];
    const html = await (
      await open(Pedidos, '/cuenta/pedidos', { world: { account: account(), accountOrders } })
    ).text();
    expect(visibleText(html)).toContain('A-0013');
    expect(visibleText(html)).toContain('Entregado');
    expect(visibleText(html)).not.toContain('Pagado');
  });
}

function returnedListCases(): void {
  it('SAP Order closed with a return in the list: «Mis pedidos» dice Pedido con devolución', async () => {
    const accountOrders = [
      order(14, { code: 'A-0014', status: 'PAID', expiresAt: null, deliveryStatus: 'RETURNED' }),
    ];
    const html = await (
      await open(Pedidos, '/cuenta/pedidos', { world: { account: account(), accountOrders } })
    ).text();
    expect(visibleText(html)).toContain('Pedido con devolución');
    expect(visibleText(html)).not.toContain('Pagado');
  });

  it('un pedido con un paso que la tienda no conoce se lista como Pagado, sin fallar', async () => {
    const accountOrders = [
      order(15, { status: 'PAID', expiresAt: null, deliveryMode: 'DRONE', deliveryStatus: 'SENT' }),
    ];
    const seen = await open(Pedidos, '/cuenta/pedidos', {
      world: { account: account(), accountOrders },
    });
    expect(seen.response.status).toBe(200);
    expect(visibleText(await seen.text())).toContain('Pagado');
  });
}

function noOrdersCases(): void {
  it('SAP No orders: dice que todavía no hay pedidos y enlaza al catálogo', async () => {
    const html = await (await open(Pedidos, '/cuenta/pedidos')).text();
    expect(visibleText(html)).toContain('Todavía no tienes pedidos');
    expect(html).toContain('href="/catalogo"');
  });
}

function pagingCases(): void {
  it('SAP Next page of orders: la API recibe page=2 y se ven 5 pedidos', async () => {
    const accountOrders = Array.from({ length: 25 }, (_, i) => order(i + 1));
    const seen = await open(Pedidos, '/cuenta/pedidos?pagina=2', {
      world: { account: account(), accountOrders },
    });
    const html = await seen.text();
    expect(callsTo(seen.api, 'GET', '/customer/orders')[0]?.search).toBe('?page=2');
    expect(html.match(/href="\/pedido\//g)).toHaveLength(5);
    expect(html).toContain('rel="prev"');
  });
}

function accessCases(): void {
  it('SAP Incomplete profile on an account page: /cuenta/pedidos lleva al perfil', async () => {
    const world = { account: account({ phone: null, profileComplete: false }) };
    const seen = await open(Pedidos, '/cuenta/pedidos', { world });
    expect(seen.response.status).toBe(303);
    expect(seen.location).toBe('/cuenta/perfil?volver=/cuenta/pedidos');
  });

  it('un 401 al leer los pedidos borra la sesión y lleva a entrar', async () => {
    const accountReplies = { 'GET /customer/orders': { status: 401 } };
    const seen = await open(Pedidos, '/cuenta/pedidos', {
      world: { account: account(), accountReplies },
    });
    expect(seen.location).toBe('/cuenta/entrar?volver=/cuenta/pedidos&aviso=sesion-vencida');
  });

  it('SAP Headers of an account page: privada y noindex', async () => {
    const seen = await open(Pedidos, '/cuenta/pedidos');
    expect(seen.response.headers.get('cache-control')).toBe('private, no-store');
    expect(seen.response.headers.get('x-robots-tag')).toBe('noindex');
  });
}

const BOTA = card();
const world = (slugs: string[]) => ({ account: account(), wishlist: { slugs, cards: [BOTA] } });

function wishlistCases(): void {
  it('SAP Remove button outside the card: el botón no está dentro del enlace de la tarjeta', async () => {
    const html = await (
      await open(Deseos, '/cuenta/deseos', { world: world(['bota-andes']) })
    ).text();
    expect(visibleText(html)).toContain('Quitar de mi lista');
    const anchors = html.match(/<a\b[\s\S]*?<\/a>/g) ?? [];
    expect(anchors.some((anchor) => anchor.includes('Quitar de mi lista'))).toBe(false);
    expect(html).toMatch(/<form[^>]*method="post"[^>]*action="\/cuenta\/deseos"/);
  });

  it('SAP Remove from the list page: el POST quita el producto y vuelve a /cuenta/deseos', async () => {
    const form = { accion: 'quitar', slug: 'bota-andes', volver: '/cuenta/deseos' };
    const seen = await open(Deseos, '/cuenta/deseos', {
      method: 'POST',
      form,
      world: world(['bota-andes']),
    });
    expect(callsTo(seen.api, 'DELETE', '/customer/wishlist/bota-andes')).toHaveLength(1);
    expect(seen.response.status).toBe(303);
    expect(seen.location).toBe('/cuenta/deseos');
  });
}

function emptyCases(): void {
  it('SAP Empty list: explica cómo guardar desde el detalle', async () => {
    const html = await (await open(Deseos, '/cuenta/deseos', { world: world([]) })).text();
    expect(visibleText(html)).toContain('Guardar en mi lista');
  });
}

function saveCases(): void {
  it('guardar llama a PUT y vuelve a `volver`', async () => {
    const form = { accion: 'guardar', slug: 'bota-andes', volver: '/p/bota-andes' };
    const seen = await open(Deseos, '/cuenta/deseos', { method: 'POST', form });
    expect(callsTo(seen.api, 'PUT', '/customer/wishlist/bota-andes')).toHaveLength(1);
    expect(seen.location).toBe('/p/bota-andes');
  });

  it('sin sesión lleva a entrar con volver y no llama a la API', async () => {
    const form = { accion: 'guardar', slug: 'bota-andes', volver: '/p/bota-andes' };
    const seen = await visit(Deseos, '/cuenta/deseos', { method: 'POST', form });
    expect(seen.location).toBe('/cuenta/entrar?volver=/p/bota-andes');
    expect(seen.api).toHaveLength(0);
  });
}

function fullCases(): void {
  it('un 422 vuelve con el aviso de lista llena y un volver externo cae en /cuenta', async () => {
    const accountReplies = { 'PUT /customer/wishlist/bota-andes': { status: 422 } };
    const form = { accion: 'guardar', slug: 'bota-andes', volver: '/p/bota-andes' };
    const full = await open(Deseos, '/cuenta/deseos', {
      method: 'POST',
      form,
      world: { account: account(), accountReplies },
    });
    expect(full.location).toBe('/p/bota-andes?aviso=lista-llena');
    const out = await open(Deseos, '/cuenta/deseos', {
      method: 'POST',
      form: { ...form, volver: 'https://otro.sitio' },
    });
    expect(out.location).toBe('/cuenta');
  });
}

function failCases(): void {
  it('un 503 al quitar desde Mi lista vuelve con el aviso y la página lo muestra', async () => {
    const accountReplies = { 'DELETE /customer/wishlist/bota-andes': { status: 503 } };
    const form = { accion: 'quitar', slug: 'bota-andes', volver: '/cuenta/deseos' };
    const stub = { ...world(['bota-andes']), accountReplies };
    const seen = await open(Deseos, '/cuenta/deseos', { method: 'POST', form, world: stub });
    expect(seen.location).toBe('/cuenta/deseos?aviso=lista-error');
    const page = await open(Deseos, '/cuenta/deseos?aviso=lista-error', {
      world: world(['bota-andes']),
    });
    expect(await page.text()).toContain('No pudimos cambiar tu lista. Intenta otra vez');
  });
}

function noticeKeepCases(): void {
  it('con la API caída, un 429 o un 404 también avisan; el aviso no se duplica ni pierde talla y color', async () => {
    for (const status of [0, 429, 404]) {
      const accountReplies = { 'PUT /customer/wishlist/bota-andes': { status } };
      const form = {
        accion: 'guardar',
        slug: 'bota-andes',
        volver: '/p/bota-andes?talla=38&color=Negro&aviso=lista-llena',
      };
      const seen = await open(Deseos, '/cuenta/deseos', {
        method: 'POST',
        form,
        world: { account: account(), accountReplies },
      });
      const to = new URL(seen.location ?? '', 'https://tienda.test');
      expect(to.pathname).toBe('/p/bota-andes');
      expect(to.searchParams.getAll('aviso')).toEqual(['lista-error']);
      expect(to.searchParams.get('talla')).toBe('38');
      expect(to.searchParams.get('color')).toBe('Negro');
    }
  });
}

describe('mis pedidos', ordersCases);
describe('mis pedidos: entregado', deliveredListCases);
describe('mis pedidos: devolución y paso desconocido', returnedListCases);
describe('mis pedidos: sin pedidos', noOrdersCases);
describe('fallas de la lista', failCases);
describe('el aviso conserva el destino', noticeKeepCases);
describe('páginas de pedidos', pagingCases);
describe('acceso a las listas', accessCases);
describe('mi lista', wishlistCases);
describe('lista vacía', emptyCases);
describe('guardar desde otras páginas', saveCases);
describe('lista llena', fullCases);
