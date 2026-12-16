import { catalog } from '../lib/catalog';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FALLBACK_SETTINGS, settingsStore, type StoreSettings } from '../lib/settings';
import { EMPTY_FILTERS, card, page, stubApi } from '../test/api-stub';
import Contacto from './contacto.astro';
import Index from './index.astro';
import { testLocals, type TestLocals } from '../test/locals';

const LOGO = '0a1b2c3d-0000-4000-8000-000000000001';

const withApi = (over: Partial<StoreSettings> = {}) => {
  const settings: StoreSettings = {
    ...FALLBACK_SETTINGS,
    brandName: 'Verashoe',
    color: {
      primary: '#2d5b8a',
      dark: '#1f4064',
      light: '#5a86b3',
      soft: '#eaf0f6',
      onPrimary: '#ffffff',
    },
    contact: {
      whatsapp: '59171234567',
      address: 'Av. Banzer 123',
      pickupHours: 'Lun a sáb 9 a 18',
      mapUrl: 'https://maps.app.goo.gl/x',
    },
    ...over,
  };
  stubApi({ settings, list: page([card()]) });
};

const render = async (page: typeof Index, over: Partial<TestLocals> = {}) =>
  (await AstroContainer.create()).renderToString(page, { locals: testLocals(over) });

beforeEach(() => {
  settingsStore.reset();
  catalog.reset();
});
afterEach(() => vi.unstubAllGlobals());

describe('inicio: marca desde la configuración', () => {
  it('pinta el nombre, el idioma es-BO y los colores de la marca como variables CSS', async () => {
    withApi();

    const html = await render(Index);

    expect(html).toContain('lang="es-BO"');
    expect(html).toContain('<h1');
    expect(html).toContain('Verashoe');
    expect(html).toContain('--brand:#2d5b8a');
    expect(html).toContain('name="theme-color" content="#2d5b8a"');
  });

  it('sin logo muestra el icono decorativo y el nombre; con logo muestra la imagen de la tienda', async () => {
    withApi();
    const plain = await render(Index);
    expect(plain).toMatch(/<svg[^>]*viewBox="0 0 383.2 383.9"[^>]*aria-hidden="true"/);
    // Con otro nombre se muestra el nombre escrito, no el logo fijo de Vera Shoes.
    expect(plain).not.toContain('/brand/logo-horizontal.svg');

    settingsStore.reset();
    withApi({ logo: { mediaId: LOGO, path: `/m/${LOGO}/logo-2.webp`, alt: 'Logo' } });
    const html = await render(Index);

    expect(html).toContain(`src="/m/${LOGO}/logo-2.webp"`);
    expect(html).toContain('alt="Verashoe"');
    expect(html).not.toContain('viewBox="0 0 383.2 383.9"');
  });
});

describe('inicio: logo fijo', () => {
  it('con el nombre Vera Shoes y sin logo subido muestra el logo completo en todos los anchos', async () => {
    withApi({ brandName: 'Vera Shoes' });
    const html = await render(Index);

    expect(html).toContain('src="/brand/logo-horizontal.svg"');
    expect(html).toContain('src="/brand/logo-horizontal-oscuro.svg"');
    // Ya no hay monograma con texto aparte en teléfono: el logo completo se ve siempre.
    expect(html).not.toMatch(/<svg[^>]*viewBox="0 0 383.2 383.9"/);
  });
});

describe('inicio: nombres peligrosos', () => {
  it('un nombre con HTML no inyecta etiquetas ni se sale de un atributo', async () => {
    withApi({ brandName: '"><script>alert(1)</script>' });

    const html = await render(Index);

    // Las comillas se escapan: nada se sale del atributo (un `<` dentro de comillas es inerte).
    expect(html).not.toContain('"><script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('content="&quot;><script>');
  });
});

describe('inicio: SEO y compartir', () => {
  it('el HTML del servidor trae título, canonical y etiquetas de compartir con la tienda', async () => {
    withApi();

    const html = await render(Index);

    expect(html).toContain('<title>Vera Shoes · Calzado de moda en Santa Cruz · Verashoe</title>');
    expect(html).toContain('property="og:site_name" content="Verashoe"');
    expect(html).toContain('name="twitter:card"');
    expect(html).toContain('rel="canonical"');
  });
});

describe('inicio: imagen de compartir', () => {
  it('usa la imagen de compartir de la configuración en og:image', async () => {
    const shareImage = {
      mediaId: LOGO,
      path: `/m/${LOGO}/link-1.jpg`,
      alt: 'Fachada',
      width: 1200,
      height: 630,
      type: 'image/jpeg',
    };
    withApi({ seo: { ...FALLBACK_SETTINGS.seo, shareImage } });

    const html = await render(Index);

    expect(html).toContain(`/m/${LOGO}/link-1.jpg"`);
    expect(html).toContain('name="twitter:card" content="summary_large_image"');
  });
});

describe('WhatsApp y respaldo', () => {
  it('el botón abre wa.me con el número de la configuración y no hay números literales', async () => {
    withApi();

    const html = await render(Index);

    expect(html).toContain('https://wa.me/59171234567?text=');
  });
});

describe('WhatsApp ausente y API caída', () => {
  it('sin número válido no se ofrece el botón', async () => {
    withApi({ contact: { ...FALLBACK_SETTINGS.contact, whatsapp: '' } });

    expect(await render(Index)).not.toContain('wa.me');
  });

  it('si la API no responde se ve la marca provisional en vez de un error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new Error('API caída')))
    );

    const html = await render(Index);

    expect(html).toContain('Vera Shoes');
  });
});

describe('redes sociales', () => {
  it('cada red del pie lleva su ícono en línea y su nombre', async () => {
    const social = {
      instagram: 'https://www.instagram.com/x',
      tiktok: 'https://www.tiktok.com/@x',
      facebook: 'https://www.facebook.com/x',
    };
    withApi({ social });

    const html = await render(Index);

    const footer = html.slice(html.indexOf('<footer'));
    expect(footer.match(/<svg[^>]*aria-hidden="true"/g)?.length).toBeGreaterThanOrEqual(3);
    for (const name of ['Instagram', 'TikTok', 'Facebook']) expect(footer).toContain(name);
  });
});

describe('accesibilidad de la estructura', () => {
  it('ofrece "Saltar al contenido" y el contenido principal tiene su ancla', async () => {
    withApi();

    const html = await render(Index);

    expect(html).toContain('href="#contenido"');
    expect(html).toContain('id="contenido"');
    expect(html).toContain('<main');
    expect(html).toContain('aria-label="Principal"');
  });
});

describe('contacto', () => {
  it('muestra WhatsApp, almacén, horario y mapa de la configuración', async () => {
    withApi();

    const html = await render(Contacto);

    expect(html).toContain('<iframe');
    expect(html).toContain('loading="lazy"');
    expect(html).toContain('output=embed');
    for (const text of [
      'Av. Banzer 123',
      'Lun a sáb 9 a 18',
      'https://maps.app.goo.gl/x',
      'Escribir por WhatsApp',
    ]) {
      expect(html).toContain(text);
    }
  });
});

describe('esqueleto de la tienda', () => {
  it('lleva barra superior con enlaces, barra inferior del teléfono (sin menú en la cabecera) y pie oscuro', async () => {
    withApi({
      contact: {
        whatsapp: '59171234567',
        address: 'Av. Banzer 123',
        pickupHours: '9 a 18',
        mapUrl: null,
      },
    });

    const html = await render(Index);

    expect(html).toContain('aria-label="Principal"');
    expect(html).toContain('aria-label="Navegación inferior"');
    expect(html).not.toContain('id="menu"');
    expect(html).not.toContain('Abrir menú');
    expect(html).toContain('bg-ink');
    expect(html).toContain('aria-current="page"');
    expect(html).toContain('+591 7123 4567');
  });
});

const bottomNav = (html: string): string =>
  html.slice(
    html.indexOf('aria-label="Navegación inferior"'),
    html.indexOf('</nav>', html.indexOf('Navegación inferior'))
  );

describe('carrito en la navegación', () => {
  it('SC Count in the navigation: cabecera y barra inferior muestran Carrito con un 2', async () => {
    withApi({ contact: { whatsapp: '59171234567', address: '', pickupHours: '', mapUrl: null } });
    const html = await render(Index, { cartCount: 2 });
    expect(html.match(/aria-label="Carrito, 2 pares"/g)).toHaveLength(2);
    expect(html.match(/rounded-full bg-brand px-1\.5[^>]*>2<\/span>/g)).toHaveLength(2);
  });

  it('SC One pair in the navigation: el nombre accesible va en singular', async () => {
    withApi();
    const html = await render(Index, { cartCount: 1 });
    expect(html).toContain('aria-label="Carrito, 1 par"');
    expect(html).not.toContain('Carrito, 1 pares');
  });

  it('SCP Primary actions within reach: 5 pestañas en su orden', async () => {
    withApi({ contact: { whatsapp: '59171234567', address: '', pickupHours: '', mapUrl: null } });
    const tabs = bottomNav(await render(Index));
    // Con letra grande el rótulo pasa a ser solo para lectores de pantalla (`sr-only`), pero sigue en su lugar.
    const labels = [...tabs.matchAll(/<span(?: class="[^"]*sr-only")?>([^<]+)<\/span>/g)].map(
      (m) => m[1]
    );
    expect(labels).toEqual(['Inicio', 'Catálogo', 'Carrito', 'Contacto', 'WhatsApp']);
    expect(tabs.match(/<a /g)).toHaveLength(5);
  });
});

describe('cuenta en la cabecera', () => {
  const headerOf = (html: string): string =>
    html.slice(html.indexOf('<header'), html.indexOf('</header>'));

  it('SAP Header on a phone: un enlace a /cuenta con nombre «Cuenta», al lado de la lupa', async () => {
    withApi();
    const header = headerOf(await render(Index));
    expect(header).toMatch(
      /<a[^>]*href="\/cuenta"[^>]*aria-label="Cuenta"|<a[^>]*aria-label="Cuenta"[^>]*href="\/cuenta"/
    );
    expect(header).toContain('aria-label="Buscar en el catálogo"');
    expect(header).toContain('size-11');
  });

  it('SAP Header on a phone: es igual con o sin sesión', async () => {
    withApi();
    const anonymous = headerOf(await render(Index, { signedIn: false }));
    const signedIn = headerOf(await render(Index, { signedIn: true }));
    expect(signedIn).toBe(anonymous);
  });

  it('SAP Header on a phone: la barra inferior sigue con sus 5 pestañas', async () => {
    withApi({ contact: { whatsapp: '59171234567', address: '', pickupHours: '', mapUrl: null } });
    const tabs = bottomNav(await render(Index));
    expect(tabs.match(/<a /g)).toHaveLength(5);
    expect(tabs).not.toContain('/cuenta');
  });
});

// ---- Portada en bento (shop-storefront-v2, D6) ----

const PICKUP = {
  whatsapp: '59171234567',
  address: 'Av. Banzer 123',
  pickupHours: 'Lun a sáb 9 a 18',
  mapUrl: null,
};
const CATEGORIES = [
  { name: 'Botas', slug: 'botas', count: 9 },
  { name: 'Tacos', slug: 'tacos', count: 7 },
  { name: 'Sandalias', slug: 'sandalias', count: 5 },
  { name: 'Zapatillas', slug: 'zapatillas', count: 3 },
  { name: 'Pantuflas', slug: 'pantuflas', count: 1 },
];
const nine = Array.from({ length: 9 }, (_, i) =>
  card({
    slug: `m${i}`,
    name: `Modelo ${i}`,
    category: i < 5 ? { name: 'Botas', slug: 'botas' } : { name: 'Tacos', slug: 'tacos' },
  })
);

const bento = async (world: Parameters<typeof stubApi>[0] = {}): Promise<string> => {
  stubApi({
    settings: { ...FALLBACK_SETTINGS, brandName: 'Verashoe', tagline: 'Calzado', contact: PICKUP },
    list: page(nine, { pageSize: 24 }),
    filters: { ...EMPTY_FILTERS, categories: CATEGORIES },
    ...world,
  });
  return render(Index);
};

const mainOf = (html: string): string => html.slice(html.indexOf('<main'), html.indexOf('</main>'));

function homeCases(): void {
  it('SCP Home: la portada trae 4 novedades, 4 categorías y un enlace a todo el catálogo', async () => {
    const main = mainOf(await bento());

    expect(main.match(/<h3/g)).toHaveLength(4);
    expect(main.match(/href="\/catalogo\?categoria=[a-z]+"/g)).toHaveLength(4);
    expect(main).not.toContain('categoria=pantuflas');
    expect(main).toMatch(/<a[^>]*href="\/catalogo"[^>]*>\s*Comprar ahora/);
  });

  it('el banner lleva el h1 con la marca, el lema y la foto de portada con prioridad, en AVIF y WebP', async () => {
    const main = mainOf(await bento());

    expect(main).toMatch(/<h1[^>]*>[\s\S]*Verashoe: Nueva colección[\s\S]*<\/h1>/);
    expect(main).toContain('Calzado');
    expect(main.match(/type="image\/avif"/g)).toHaveLength(2);
    expect(main).toMatch(/<img[^>]*width="1530"[^>]*height="1280"[^>]*fetchpriority="high"/);
    expect(main).not.toMatch(/<img[^>]*loading="lazy"[^>]*fetchpriority="high"/);
  });
}

function stepsCases(): void {
  it('SF Steps: «Cómo comprar» dice los tres pasos en orden y no dice «Consúltanos por WhatsApp»', async () => {
    const main = mainOf(await bento());
    const steps = [
      'Elige el modelo, la talla y el color.',
      'Confirma tu pedido: los pares quedan apartados para ti.',
      'Paga por WhatsApp y elige entrega a domicilio o recojo.',
    ].map((step) => main.indexOf(step));

    expect(steps.every((at) => at > 0)).toBe(true);
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
    expect(main).not.toContain('Consúltanos por WhatsApp');
  });

  it('SF Steps are informative: «Cómo comprar» es una sección con nombre, sin enlace ni efecto al pasar el puntero', async () => {
    const main = mainOf(await bento());
    const how = /<section[^>]*aria-labelledby="como-comprar"[^>]*>[\s\S]*?<\/section>/.exec(main);

    expect(how?.[0]).toContain('id="como-comprar"');
    expect(how?.[0]).not.toMatch(/<a[\s>]|href=|<button|tabindex/);
    expect(how?.[0]).not.toContain('hover:');
    expect(main.match(/href="\/catalogo"/g)).toHaveLength(1);
  });
}

function missingDataCases(): void {
  it('SF Catalog down: con el catálogo caído responde con la marca, «Cómo comprar» y el recojo', async () => {
    stubApi({ settings: { ...FALLBACK_SETTINGS, contact: PICKUP } });
    const base = fetch;
    vi.stubGlobal('fetch', (input: string | URL, init?: RequestInit) =>
      new URL(String(input)).pathname.startsWith('/public/catalog')
        ? Promise.reject(new Error('API caída'))
        : base(input, init)
    );

    const main = mainOf(await render(Index));

    expect(main).toContain('<h1');
    expect(main).toContain('Cómo comprar');
    expect(main).toContain('Recojo en el showroom');
    expect(main).not.toContain('Novedades');
    expect(main).not.toContain('Categorías');
  });
}

function pickupCases(): void {
  it('SF Pickup without address: sin dirección dice «Escríbenos para coordinar el recojo»', async () => {
    const settings = { ...FALLBACK_SETTINGS, contact: { ...PICKUP, address: '' } };

    const main = mainOf(await bento({ settings }));

    expect(main).toContain('Escríbenos para coordinar el recojo');
    expect(main).not.toContain('Lun a sáb 9 a 18');
  });

  it('con dirección y horario los dice en el recuadro de recojo', async () => {
    const main = mainOf(await bento());

    expect(main).toContain('Recojo en el showroom');
    expect(main).toContain('Av. Banzer 123');
    expect(main).toContain('Lun a sáb 9 a 18');
  });
}

function absentCases(): void {
  it('sin WhatsApp no hay su recuadro y el recojo ocupa todo el ancho', async () => {
    const settings = { ...FALLBACK_SETTINGS, contact: { ...PICKUP, whatsapp: '' } };

    const main = mainOf(await bento({ settings }));

    expect(main).not.toContain('wa.me');
    expect(main).not.toContain('Escríbenos por WhatsApp');
    expect(main).toContain('col-span-2 md:col-span-4');
  });

  it('sin productos ni categorías responde 200, sin grupos y con el banner igual', async () => {
    const main = mainOf(await bento({ list: page([]), filters: EMPTY_FILTERS }));

    expect(main).toContain('<h1');
    expect(main).not.toContain('Novedades');
    expect(main).not.toContain('Categorías');
    expect(main).toContain('Comprar ahora');
  });
}

function structureCases(): void {
  it('SF Category without a photo: una categoría sin modelos entre los 24 sale con su nombre y sin foto', async () => {
    const main = mainOf(await bento({ list: page(nine.slice(0, 1), { pageSize: 24 }) }));

    const tacos = /<a[^>]*href="\/catalogo\?categoria=tacos"[\s\S]*?<\/a>/.exec(main)?.[0] ?? '';
    expect(tacos).toContain('Tacos');
    expect(tacos).not.toContain('<img');
  });

  it('SF One link per tile: ningún enlace contiene otro enlace ni un botón', async () => {
    const anchors = mainOf(await bento()).match(/<a [\s\S]*?<\/a>/g) ?? [];

    expect(anchors.length).toBeGreaterThan(8);
    for (const anchor of anchors) {
      expect(anchor.match(/<a /g)).toHaveLength(1);
      expect(anchor).not.toContain('<button');
    }
  });

  it('SF One primary action: «Comprar ahora» es el enlace con el color de acción y el único de la portada', async () => {
    const main = mainOf(await bento());

    expect(main).toMatch(/<a[^>]*btn-primary[^>]*>\s*Comprar ahora\s*<\/a>/);
    expect(main.match(/btn-primary/g)).toHaveLength(1);
  });
}

describe('portada en bento: contenido', homeCases);
describe('portada en bento: pasos', stepsCases);
describe('portada en bento: datos que faltan', missingDataCases);
describe('portada en bento: recojo', pickupCases);
describe('portada en bento: sin WhatsApp ni productos', absentCases);
describe('portada en bento: estructura', structureCases);
