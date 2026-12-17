import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { account, card, detail, stubApi, withWhatsapp } from '../test/api-stub';
import { cookieHeader } from '../test/cookies';
import { callsTo, visit } from '../test/account-harness';
import Catalogo from './catalogo.astro';
import Deseos from './cuenta/deseos.astro';
import type { Product } from '../lib/catalog';
import Product_ from './p/[slug].astro';
import { testLocals } from '../test/locals';

afterEach(() => vi.unstubAllGlobals());

const ORIGIN = 'https://tienda.test';
const run = async (query = '', ref: string | null = null) => {
  const container = await AstroContainer.create();
  const request = new Request(`${ORIGIN}/p/bota-andes${query}`);
  return container.renderToResponse(Product_, {
    params: { slug: 'bota-andes' },
    request,
    locals: testLocals({ ref }),
  });
};
const html = async (query = '', ref: string | null = null) => (await run(query, ref)).text();
const world = (product: Product | null | Error, number = '59171234567') =>
  stubApi({ settings: withWhatsapp(number), product });

describe('detalle: contenido', () => {
  it('muestra nombre, precio en Bs, descripción, categoría y la galería con todas las fotos', async () => {
    world(detail());

    const page = await html();

    for (const text of ['Bota Andes', 'Bs 349,90', 'Cuero genuino', 'Botas'])
      expect(page).toContain(text);
    expect(page).toContain('/m/a/card-1.webp');
    expect(page).toContain('/m/b/card-1.webp');
    expect(page).toContain('aria-label="Fotos de Bota Andes"');
  });

  it('las imágenes declaran ancho y alto y la principal carga con prioridad', async () => {
    world(detail());

    const page = await html();

    expect(page).toContain('width="800" height="1000" loading="eager" fetchpriority="high"');
    expect(page).toContain('loading="lazy"');
  });

  it('sin fotos muestra un recuadro con el nombre y no una imagen rota', async () => {
    world(detail({ photos: [] }));

    const page = await html();

    expect(page).not.toContain('card-1.webp');
    expect(page).toContain('aspect-[4/5]');
  });
});

describe('detalle: talla y color', () => {
  it('talla y color son grupos con título; las agotadas no se muestran si hay otras disponibles', async () => {
    world(detail());

    const page = await html();

    expect(page).toContain('<legend class="mb-1 font-semibold">Talla</legend>');
    expect(page).toMatch(/value="39"/);
    expect(page).not.toMatch(/value="40"/);
    expect(page).toContain('Últimas');
  });
});

describe('detalle: un solo color disponible', () => {
  it('si el grupo de color se oculta, el color elegido viaja en el formulario', async () => {
    world(detail());

    const page = await html('?talla=38&color=Negro');

    expect(page).not.toContain('<legend class="mb-1 font-semibold">Color</legend>');
    expect(page).toMatch(/<input[^>]*type="hidden"[^>]*name="color"[^>]*value="Negro"/);
  });
});

describe('detalle: todo agotado', () => {
  it('con todo agotado las tallas se ven desactivadas y se puede preguntar cuándo vuelve', async () => {
    const variants = detail().variants.map((variant) => ({
      ...variant,
      availability: 'out' as const,
    }));
    world(detail({ availability: 'out', variants }));

    const page = await html();

    expect(page).toMatch(/value="40"[^>]*disabled/);
    expect(page).toContain('Agotada');
  });

  it('la elección viene de la URL: talla y color quedan marcados sin JavaScript', async () => {
    world(detail());

    const page = await html('?talla=38&color=Negro');

    expect(page).toMatch(/value="38"[^>]*checked/);
    expect(page).toContain('data-variant-form');
    expect(page).toContain('no-js-only');
  });
});

describe('detalle: color en la URL', () => {
  it('SCP Color in the URL: la foto del color va primera, sin JavaScript', async () => {
    const photo = (name: string, color: string) => ({
      alt: name,
      card: `/m/${name}/card.webp`,
      thumb: `/m/${name}/thumb.webp`,
      link: `/m/${name}/link.jpg`,
      color,
    });
    world(detail({ photos: [photo('negro', 'Negro'), photo('beige', 'Beige')] }));

    const page = await html('?color=Beige');

    expect(page.indexOf('/m/beige/card.webp')).toBeLessThan(page.indexOf('/m/negro/card.webp'));
    expect(page).toContain('Foto 1 de 2, beige');
  });
});

// El enlace de WhatsApp del producto (la cabecera y el pie tienen otros con un texto genérico).
const productLink = (page: string): string =>
  [...page.matchAll(/href="(https:\/\/wa\.me\/\d+\?text=[^"]+)"/g)]
    .map((match) => decodeURIComponent(match[1] ?? ''))
    .find((link) => link.includes('Bota Andes')) ?? '';

describe('detalle: botón de WhatsApp', () => {
  it('con talla elegida arma el mensaje con producto, talla, color, código y referencia', async () => {
    world(detail());

    const page = await html('?talla=38&color=Negro', 'live-nov');

    expect(page).toContain('Consultar por WhatsApp');
    const link = productLink(page);
    expect(link).toContain('Bota Andes');
    expect(link).toContain('Talla: 38');
    expect(link).toContain('Color: Negro');
    expect(link).toContain('Código: BOT-38-NEG');
    expect(link).toContain('Ref: live-nov');
  });

  it('sin talla pide elegirla: el botón lleva al selector y no abre WhatsApp', async () => {
    world(detail());

    const page = await html();

    expect(page).toContain('Elige tu talla');
    expect(page).toContain('href="#talla"');
    expect(page).not.toContain('Consultar por WhatsApp');
  });
});

describe('product-page (2)', () => {
  it('una talla agotada en la URL no habilita el botón', async () => {
    world(detail());

    expect(await html('?talla=40&color=Negro')).not.toContain('Consultar por WhatsApp');
  });

  it('con todo agotado ofrece preguntar cuándo vuelve, sin talla', async () => {
    const variants = detail().variants.map((variant) => ({
      ...variant,
      availability: 'out' as const,
    }));
    world(detail({ availability: 'out', variants }));

    const page = await html();

    expect(page).toContain('Preguntar cuándo vuelve');
    expect(
      decodeURIComponent(
        /wa\.me\/\d+\?text=([^"]+)"[^>]*>\s*<svg[^>]*>.*?Preguntar/s.exec(page)?.[1] ?? ''
      )
    ).not.toContain('Talla:');
  });
});

describe('product-page (3)', () => {
  it('sin número de WhatsApp en la configuración no hay botón ni barra fija', async () => {
    world(detail(), '');

    const page = await html('?talla=38&color=Negro');

    expect(page).not.toContain('Consultar por WhatsApp');
    expect(page).not.toContain('fixed inset-x-0 bottom-0 z-20');
  });

  it('en teléfono la barra del botón va encima de la barra de navegación, que sigue visible', async () => {
    world(detail());

    const page = await html('?talla=38&color=Negro');

    expect(page).toContain('bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30');
    expect(page).toContain('aria-label="Navegación inferior"');
  });
});

describe('detalle: coherencia con la tarjeta', () => {
  it('las opciones son píldoras redondas del mismo estilo y ninguna lleva texto de estado dentro', async () => {
    world(detail());

    const page = await html('?talla=38&color=Negro');
    const picker = page.slice(page.indexOf('data-variant-form'), page.indexOf('type="submit"'));

    expect(picker).toContain('rounded-full');
    expect(picker).toContain('has-[:checked]:bg-brand-dark');
    expect(picker).not.toContain('rounded-xl border-2');
    expect(picker).not.toMatch(/<span class="text-xs font-medium text-warning">/);
  });

  it('"Últimas unidades" es un punto con leyenda, no texto dentro de la opción', async () => {
    world(detail());

    const picker = (await html('?talla=38&color=Negro')).split('data-variant-form')[1] ?? '';

    expect(picker).toContain('bg-warning ring-2 ring-white');
    expect(picker).toContain('<span class="sr-only">, últimas unidades</span>');
    expect(picker).toMatch(/Últimas unidades\s*<\/p>/);
  });
});

describe('detalle: disponibilidad de la variante elegida', () => {
  it('la disponibilidad que se ve es la de la variante elegida y va en el bloque que se actualiza', async () => {
    world(detail());

    const block = (await html('?talla=39&color=Negro')).split('data-live="price"')[1] ?? '';

    expect(block.slice(0, block.indexOf('data-variant-form'))).toContain('Últimas unidades');
    expect((await html('?talla=38&color=Negro')).split('data-live="price"')[1]).toContain(
      'Disponible'
    );
  });
});

const mixedPrices = (): Product =>
  detail({
    price: '305.00',
    priceVaries: true,
    variants: [
      { size: '36', color: 'Rojo', sku: 'SAN-36-ROJ', price: '305.00', availability: 'in_stock' },
      { size: '37', color: 'Rojo', sku: 'SAN-37-ROJ', price: '350.00', availability: 'in_stock' },
    ],
  });

describe('detalle: precio por variante', () => {
  it('sin elegir dice "Desde" y pide elegir; cada talla muestra su precio', async () => {
    world(mixedPrices());

    const page = await html();

    expect(page).toContain('Desde Bs 305,00');
    expect(page).toContain('Elige talla y color para ver su precio');
    expect(page).toContain('Bs 350,00');
  });

  it('con la talla elegida muestra su precio, dice cuál es y lo manda por WhatsApp', async () => {
    world(mixedPrices());

    const page = await html('?talla=37&color=Rojo');

    expect(page).toContain('Talla 37 · Rojo');
    // El título para compartir sí lleva «Desde»: se mira solo lo que ve la visita.
    expect(page.slice(page.indexOf('<body'))).not.toContain('Desde Bs 305,00');
    expect(productLink(page)).toContain('Precio: Bs 350,00');
  });

  it('con un solo precio aclara que vale para todas las tallas y colores', async () => {
    world(detail());

    expect(await html()).toContain('El mismo precio en todas las tallas y colores');
  });
});

describe('detalle: qué pasa tras tocar el botón', () => {
  it('SCP Phone product page: explica el final del flujo para todos los anchos', async () => {
    world(detail());

    const page = await html('?talla=38&color=Negro');
    const note = page.slice(page.indexOf('Agregas el par al carrito'));

    expect(note.slice(0, 340)).toContain('Pagas por WhatsApp con el mensaje listo');
    expect(note.slice(0, 340)).toContain(
      'coordinamos la entrega a domicilio o el recojo en el showroom'
    );
    expect(page.slice(page.lastIndexOf('<p', page.indexOf('Agregas el par')))).not.toMatch(
      /^<p class="hidden/
    );
  });

  it('sin número de WhatsApp no promete un chat', async () => {
    world(detail(), '');

    expect(await html('?talla=38&color=Negro')).not.toContain('Pagas por WhatsApp');
  });
});

const RULES = { maxPairs: 2, maxLines: 5, holdSeconds: 1800 };
const withRules = (product: Product, rules: typeof RULES | Error = RULES) =>
  stubApi({ settings: withWhatsapp(), product, rules });
const block = (page: string, name: string): string =>
  page.split(`data-live="${name}"`)[1]?.split('data-live=')[0] ?? '';
const soldOut = (): Product =>
  detail({
    availability: 'out',
    variants: detail().variants.map((variant) => ({ ...variant, availability: 'out' as const })),
  });

function primaryActionCases(): void {
  it('SCP Size chosen: Agregar al carrito principal y Consultar por WhatsApp secundario', async () => {
    world(detail());

    const page = await html('?talla=38&color=Negro');

    expect(block(page, 'cta')).toContain('Agregar al carrito');
    expect(block(page, 'cta')).not.toContain('Consultar por WhatsApp');
    expect(block(page, 'inquiry')).toContain('Consultar por WhatsApp');
    expect(block(page, 'inquiry')).toContain('border-2 border-brand-dark');
  });

  it('SCP No size chosen yet: Elige tu talla lleva al selector y no hay consulta', async () => {
    world(detail());

    const page = await html();

    expect(block(page, 'cta')).toContain('href="#talla"');
    expect(page).not.toContain('Agregar al carrito');
    expect(page).not.toContain('Consultar por WhatsApp');
  });

  it('SCP Everything sold out: sin formulario de agregar y con Preguntar cuándo vuelve', async () => {
    world(soldOut());

    const page = await html();

    expect(page).not.toContain('Agregar al carrito');
    expect(page).not.toContain('value="agregar"');
    expect(block(page, 'cta')).toContain('Preguntar cuándo vuelve');
  });
}

function cartFormCases(): void {
  it('SCP The cart form follows the choice: el SKU del formulario es el de la talla elegida', async () => {
    world(detail());

    for (const [size, sku] of [
      ['38', 'BOT-38-NEG'],
      ['39', 'BOT-39-NEG'],
    ] as const) {
      const page = await html(`?talla=${size}&color=Negro`);
      for (const name of ['cta', 'bar']) {
        expect(block(page, name)).toContain(`name="sku" value="${sku}"`);
        expect(block(page, name)).toContain('name="slug" value="bota-andes"');
        expect(block(page, name)).toContain('action="/carrito"');
      }
    }
  });

  it('SCP Call to action always reachable on a phone: la barra lleva el formulario', async () => {
    world(detail());

    const bar = block(await html('?talla=38&color=Negro'), 'bar');

    expect(bar).toContain('Agregar al carrito');
    expect(bar).toContain('name="accion" value="agregar"');
    expect(bar).not.toContain('Consultar por WhatsApp');
  });
}

function withoutChatCases(): void {
  it('sin número de WhatsApp igual se puede agregar y la barra existe', async () => {
    world(detail(), '');

    const page = await html('?talla=38&color=Negro');

    expect(block(page, 'bar')).toContain('Agregar al carrito');
    expect(page).not.toContain('Consultar por WhatsApp');
  });
}

function holdTimeCases(): void {
  it('SCP Hold time from the rules: dice los minutos de holdSeconds', async () => {
    withRules(detail());

    expect(await html('?talla=38&color=Negro')).toContain('quedan apartados 30 minutos');
  });

  it('SCP Rules unavailable on the product page: lo dice sin nombrar un tiempo', async () => {
    withRules(detail(), new Error('reglas caídas'));

    const page = await html('?talla=38&color=Negro');
    const note = page.slice(page.indexOf('Agregas el par al carrito'));

    expect(note.slice(0, 220)).toContain('quedan apartados. Pagas por WhatsApp');
    expect(note.slice(0, 220)).not.toContain('minutos');
  });
}

describe('detalle: acción principal', primaryActionCases);
describe('detalle: formulario del carrito', cartFormCases);
describe('detalle: sin WhatsApp', withoutChatCases);
describe('detalle: tiempo del apartado', holdTimeCases);

// ---- Guardar en mi lista ----

const sessionRun = async (slugs: string[], query = '') => {
  const api = stubApi({
    settings: withWhatsapp(),
    product: detail(),
    account: account(),
    wishlist: { slugs, cards: [card()] },
  });
  const container = await AstroContainer.create();
  const response = await container.renderToResponse(Product_, {
    params: { slug: 'bota-andes' },
    request: new Request(`${ORIGIN}/p/bota-andes${query}`, {
      headers: { cookie: cookieHeader({ cuenta: 'abc' }) },
    }),
    locals: testLocals({ signedIn: true }),
  });
  return { response, api, page: await response.text() };
};

function saveToListCases(): void {
  it('SCP Product page with a session: pregunta a la API y responde private, no-store', async () => {
    const { response, api } = await sessionRun([]);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(callsTo(api, 'GET', '/customer/wishlist/bota-andes')).toHaveLength(1);
  });

  it('SCP Save with a session: guardado ofrece «Quitar de mi lista», si no «Guardar en mi lista»', async () => {
    const saved = await sessionRun(['bota-andes']);
    expect(saved.page).toContain('Quitar de mi lista');
    expect(saved.page).toContain('name="accion" value="quitar"');
    const free = await sessionRun([]);
    expect(free.page).toContain('Guardar en mi lista');
    expect(free.page).toMatch(/<form[^>]*method="post"[^>]*action="\/cuenta\/deseos"/);
    expect(free.page).toContain('name="volver" value="/p/bota-andes"');
  });

  it('SCP Save without a session: el POST lleva a entrar con volver y no guarda nada', async () => {
    const form = { accion: 'guardar', slug: 'bota-andes', volver: '/p/bota-andes' };
    const seen = await visit(Deseos, '/cuenta/deseos', { method: 'POST', form });
    expect(seen.location).toBe('/cuenta/entrar?volver=/p/bota-andes');
    expect(callsTo(seen.api, 'PUT', '/customer/wishlist/bota-andes')).toHaveLength(0);
  });
}

function secondaryCases(): void {
  it('SCP Secondary action: «Guardar en mi lista» usa el estilo secundario, no el principal', async () => {
    const { page } = await sessionRun([], '?talla=38&color=Negro');
    const button = /<button[^>]*>\s*Guardar en mi lista/.exec(page)?.[0] ?? '';
    for (const cls of ['btn', 'btn-outline']) {
      expect(button.split(/[\s"]/)).toContain(cls);
    }
    expect(button).not.toContain('btn-primary');
    expect(page).toContain('Agregar al carrito');
  });

  it('SCP List full on the product page: el aviso sale junto al botón', async () => {
    const { page } = await sessionRun([], '?aviso=lista-llena');
    expect(page).toContain('Tu lista llegó a 100 productos. Quita alguno para guardar otro');
  });
}

function noCookieCases(): void {
  it('SAP Catalog without a cookie: ni el catálogo ni el detalle llaman a /customer/', async () => {
    const api = stubApi({ settings: withWhatsapp(), product: detail() });
    const container = await AstroContainer.create();
    for (const [page, path, params] of [
      [Catalogo, '/catalogo', undefined],
      [Product_, '/p/bota-andes', { slug: 'bota-andes' }],
    ] as const) {
      const response = await container.renderToResponse(page, {
        ...(params ? { params } : {}),
        request: new Request(`${ORIGIN}${path}`),
        locals: testLocals(),
      });
      expect(response.headers.get('cache-control')).not.toBe('private, no-store');
    }
    expect(api.filter((request) => request.pathname.startsWith('/customer/'))).toHaveLength(0);
  });
}

function saveFailCases(): void {
  it('un 503 al guardar desde el detalle vuelve con el aviso y el detalle lo muestra junto al botón', async () => {
    const accountReplies = { 'PUT /customer/wishlist/bota-andes': { status: 503 } };
    const form = { accion: 'guardar', slug: 'bota-andes', volver: '/p/bota-andes?talla=38' };
    const seen = await visit(Deseos, '/cuenta/deseos', {
      method: 'POST',
      cookies: { cuenta: 'abc' },
      world: { account: account(), accountReplies },
      form,
    });
    expect(seen.location).toBe('/p/bota-andes?talla=38&aviso=lista-error');
    const { page } = await sessionRun([], '?talla=38&aviso=lista-error');
    expect(page).toContain('No pudimos cambiar tu lista. Intenta otra vez');
    expect(page).toContain('role="alert"');
  });
}

describe('detalle: guardar en mi lista', saveToListCases);
describe('detalle: falla al guardar', saveFailCases);
describe('detalle: acción secundaria', secondaryCases);
describe('detalle y catálogo sin cookie', noCookieCases);
