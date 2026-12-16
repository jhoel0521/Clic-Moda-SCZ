import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FALLBACK_SETTINGS } from '../lib/settings';
import type { PublicOrder } from '../lib/orders';
import { stubApi, withWhatsapp, type ApiWorld } from '../test/api-stub';
import { testLocals } from '../test/locals';
import Pedido from './pedido/[id].astro';

afterEach(() => vi.unstubAllGlobals());

const ID = '3f6c0a52-0000-4000-8000-000000000012';
const order = (over: Partial<PublicOrder> = {}): PublicOrder => ({
  id: ID,
  code: 'A-0012',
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
      'Pedido A-0012\nSandalia Mia, talla 37, beige\nTotal: Bs 280,00\nQuiero pagar.'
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
    expect(html).toContain('Ya puedes recogerlo en el showroom. Muestra tu código al llegar.');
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
    expect(html).toContain('Te escribimos por WhatsApp cuando salga.');
  });
}

function deliveredPageCases(): void {
  it('SK Delivered: dice Entregado, también si fue a domicilio', async () => {
    for (const deliveryMode of ['PICKUP', 'DELIVERY'] as const) {
      const { html } = await show({
        status: 'PAID',
        expiresAt: null,
        deliveryMode,
        deliveryStatus: 'DELIVERED',
      });
      expect(html).toContain('Entregado');
      expect(html).toContain('Ya tienes tu pedido. Gracias por tu compra.');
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
describe('página del pedido: entregado', deliveredPageCases);
describe('página del pedido: vencido y rechazado', endStateCases);
describe('página del pedido: lectura', readCases);
describe('página del pedido: línea sin descripción', nullLineCases);
describe('página del pedido: petición', requestCases);
