import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { catalog } from '../lib/catalog';
import { settingsStore } from '../lib/settings';
import { stubApi, withWhatsapp } from '../test/api-stub';
import { testLocals } from '../test/locals';
import Privacidad from './privacidad.astro';

const TERMS = { neverPaidDays: 90, idleAccountDays: 365, backupDays: 14 };

beforeEach(() => {
  settingsStore.reset();
  catalog.reset();
  stubApi({ settings: withWhatsapp(), privacyTerms: TERMS });
});
afterEach(() => vi.unstubAllGlobals());

const render = async (): Promise<string> =>
  (await AstroContainer.create()).renderToString(Privacidad, { locals: testLocals() });

function contentCases(): void {
  it('SAP Privacy page content: qué se guarda, para qué, quién lo ve y que no se vende', async () => {
    const html = await render();
    for (const text of [
      'Tu correo.',
      'Tu nombre y tu WhatsApp.',
      'Lo que Google nos entrega',
      'Tus pedidos, tu carrito y tu lista de deseos',
      'Para entregar un pedido: la dirección o la ciudad',
      'Tus chats con la tienda por WhatsApp',
      'Para atender tus pedidos y tu cuenta',
      'Solo el equipo de la tienda',
      'No vendemos tus datos.',
    ]) {
      expect(html).toContain(text);
    }
  });

  it('SAP Privacy page content: el borrado en 7 días y los pedidos que quedan sin la cuenta', async () => {
    const html = await render();
    expect(html).toContain('Escríbenos por WhatsApp. Borramos tu cuenta en 7 días.');
    expect(html).toContain('Tus pedidos pagados quedan como registro de venta, sin tu cuenta');
    expect(html).toContain('wa.me/59171234567');
  });
}

function shippingCases(): void {
  it('SAP Shipping data in the privacy page: qué se guarda, qué recibe quien lleva el paquete y qué queda', async () => {
    const text = plain(await render());
    for (const part of [
      'Para entregar un pedido: la dirección o la ciudad, el nombre y el teléfono de quien lo recibe, la cita del recojo y notas del equipo.',
      'Solo los compartimos con quien lleva el paquete, y solo para entregarlo: le damos el nombre, el teléfono y la dirección o la ciudad de quien lo recibe.',
      'con el nombre y el WhatsApp con que los hiciste y los datos de entrega que guardamos',
    ]) {
      expect(text).toContain(part);
    }
  });

  it('ninguna frase vieja dice que no se comparte con nadie', async () => {
    expect(plain(await render())).not.toContain('ni los compartimos con nadie');
  });
}

function pageCases(): void {
  it('es indexable y su pie enlaza a ella', async () => {
    const html = await render();
    expect(html).not.toContain('noindex');
    expect(html).toContain('href="/privacidad"');
  });
}

// El texto de la sección «Cuánto tiempo guardamos tus datos», con los espacios normalizados.
const termsSection = (html: string): string => {
  const start = html.indexOf('aria-labelledby="plazos"');
  const end = html.indexOf('</section>', start);
  return html
    .slice(start, end)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');
};

function termsCases(): void {
  it('DR Page with the terms: lee 90, 365 y 14 días dentro de la sección', async () => {
    const text = termsSection(await render());
    expect(text).toContain('Cuánto tiempo guardamos tus datos');
    expect(text).toContain('90 días');
    expect(text).toContain('365 días');
    expect(text).toContain('14 días');
  });

  it('DR Chat term on the page: los chats de quien nunca compró se borran 90 días después del último mensaje', async () => {
    const text = termsSection(await render());
    expect(text).toContain(
      'Si nunca compraste, borramos tus chats con la tienda y lo que mandaste por ellos 90 días después del último mensaje'
    );
  });

  it('DR Page with the terms: la oración del pedido sin pagar nombra la dirección y dice «se cierra»', async () => {
    const text = termsSection(await render());
    expect(text).toContain(
      'tu nombre, tu WhatsApp y tu dirección de entrega 90 días después de que se cierra'
    );
  });
}

function browserOrdersCases(): void {
  it('SAP Orders in the browser: 30 días, cuenta, cerrar sesión y qué ve quien tiene el enlace', async () => {
    const html = (await render()).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    for (const text of [
      'recuerda cada pedido que haces ahí durante 30 días, hasta 20 pedidos',
      'se suman a la cuenta con la que entres o crees en ese navegador',
      '«Cerrar sesión» los olvida',
      'Quien tiene el enlace de un pedido puede ver qué se pidió, en qué estado está y, si se te devolvió dinero, cuánto y cuándo, sin nombre, sin teléfono y sin dirección',
    ]) {
      expect(html).toContain(text);
    }
  });
}

const plain = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

function sessionCases(): void {
  it('SAP Reading about the session: queda abierta hasta cerrarla o un año sin uso, y cómo cerrarla', async () => {
    const text = plain(await render());
    for (const part of [
      'Tu sesión en este navegador',
      'Tu sesión queda abierta en este navegador hasta que la cierres o pase un año sin que la uses.',
      'En un teléfono prestado, toca «Cerrar sesión» al terminar.',
      'Para cerrarla en todos lados, entra a «Mis datos» y toca «Cerrar sesión en todos mis dispositivos». En los demás navegadores quedan el carrito y los pedidos que recuerdan, y se olvidan solos en 30 días como mucho.',
    ]) {
      expect(text).toContain(part);
    }
  });

  it('la sección va antes de «Los pedidos que recuerda tu navegador»', async () => {
    const html = await render();
    expect(html.indexOf('id="sesion"')).toBeGreaterThan(html.indexOf('id="plazos"'));
    expect(html.indexOf('id="sesion"')).toBeLessThan(html.indexOf('id="navegador"'));
  });

  it('DR Page with the terms: «Si no usas tu cuenta en 365 días», ya no «Si no entras»', async () => {
    const text = termsSection(await render());
    expect(text).toContain('Si no usas tu cuenta en 365 días');
    expect(text).not.toContain('Si no entras a tu cuenta');
  });
}

function refundDataCases(): void {
  it('SAP The privacy page names the refund data: qué se guarda de una devolución y que queda con el pedido', async () => {
    expect(plain(await render())).toContain(
      'Si te devolvemos dinero: cuánto, cuándo, por qué medio y una nota del equipo. Queda con el pedido.'
    );
  });

  it('SAP The privacy page names the refund data: la cuenta con dinero por devolver no se borra', async () => {
    expect(termsSection(await render())).toContain(
      'Si no usas tu cuenta en 365 días y no tienes un pedido en curso ni dinero por devolver, la borramos.'
    );
  });

  it('SAP The privacy page names the refund data: el enlace del pedido muestra cuánto y cuándo', async () => {
    expect(plain(await render())).toContain(
      'si se te devolvió dinero, cuánto y cuándo, sin nombre, sin teléfono y sin dirección'
    );
  });
}

function placementCases(): void {
  it('la sección va entre «Quién lo ve» y «Cómo pedir que borremos tu cuenta»', async () => {
    const html = await render();
    const order = ['id="quien-lo-ve"', 'id="plazos"', 'id="borrar"'].map((id) => html.indexOf(id));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('«Qué queda después de borrar» suma la oración de los pedidos sin pagar', async () => {
    const html = (await render()).replace(/\s+/g, ' ');
    expect(html).toContain(
      'Los pedidos que nunca se pagaron se borran por plazo, como dice arriba.'
    );
  });
}

function withoutTermsCases(): void {
  it('DR API without answer: 200, el texto sin plazos y ningún número de días', async () => {
    stubApi({ settings: withWhatsapp(), privacyTerms: null });
    const text = termsSection(await render());
    expect(text).toContain('Borramos los pedidos que no se pagan, las cuentas que no se usan');
    expect(text).toContain('los chats de quien no compró');
    expect(text).toContain('Escríbenos por WhatsApp para saberlo');
    expect(text).not.toMatch(/\d+ días/);
  });

  it('DR API without answer: sin la ruta (404) tampoco inventa un plazo', async () => {
    stubApi({ settings: withWhatsapp() });
    expect(termsSection(await render())).not.toMatch(/\d+ días/);
  });

  it('DR API without answer: un valor que no es entero positivo da el texto sin plazos', async () => {
    stubApi({ settings: withWhatsapp(), privacyTerms: { ...TERMS, backupDays: 0 } });
    expect(termsSection(await render())).not.toMatch(/\d+ días/);
  });
}

describe('/privacidad', () => {
  contentCases();
  pageCases();
  shippingCases();
  termsCases();
  browserOrdersCases();
  sessionCases();
  placementCases();
  refundDataCases();
  withoutTermsCases();
});
