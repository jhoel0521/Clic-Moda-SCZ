import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { describe, expect, it } from 'vitest';
import { card } from '../test/api-stub';
import type { CardProduct } from '../lib/catalog';
import ProductCard from './ProductCard.astro';

type Shape = 'even' | 'tall' | 'short';

const render = async (product: CardProduct, shape?: Shape): Promise<string> =>
  (await AstroContainer.create()).renderToString(ProductCard, { props: { product, shape } });

// Las líneas de detalle de la franja de texto fija, en orden.
const details = (html: string): string[] =>
  [...html.matchAll(/<p class="line-clamp-1[^"]*">([^<]*)<\/p>/g)].map((match) => match[1] ?? '');

const attr = (html: string, name: string): string | undefined =>
  new RegExp(`<img[^>]* ${name}="([^"]*)"`).exec(html)?.[1];

function imageCases(): void {
  it('SF Card content in both shapes: la baja ofrece thumb 320w y card 800w, con sizes', async () => {
    const html = await render(card(), 'short');

    expect(attr(html, 'srcset')).toBe('/m/a/thumb-1.webp 320w, /m/a/card-1.webp 800w');
    expect(attr(html, 'sizes')).toBe('(width >= 64rem) 25vw, 50vw');
    expect(html).toContain('aspect-square');
  });

  it('la alta ofrece solo card, con sizes y foto 4:5', async () => {
    const html = await render(card(), 'tall');

    expect(attr(html, 'srcset')).toBe('/m/a/card-1.webp 800w');
    expect(attr(html, 'srcset')).not.toContain('thumb');
    expect(attr(html, 'sizes')).toBe('(width >= 64rem) 25vw, 50vw');
    expect(html).toContain('aspect-[4/5]');
  });

  it('la forma por omisión (even) no cambia: sin srcset ni sizes y foto 4:5', async () => {
    const html = await render(card());

    expect(attr(html, 'srcset')).toBeUndefined();
    expect(attr(html, 'sizes')).toBeUndefined();
    expect(html).toContain('aspect-[4/5]');
    expect(html).not.toContain('card-text');
  });
}

function contentCases(): void {
  it('SF Card content in both shapes: alta y baja muestran las dos líneas, el nombre, la categoría y el precio', async () => {
    for (const shape of ['tall', 'short'] as const) {
      const html = await render(card(), shape);

      expect(details(html)).toEqual(['Negro · Talla 38', 'Tallas 38, 39']);
      expect(html).toContain('Bota Andes');
      expect(html).toContain('Botas');
      expect(html).toContain('Bs 349,90');
      expect(html).toContain('card-text');
    }
  });

  it('sin variante destacada, la primera línea de detalle es el precio y la segunda queda vacía', async () => {
    const html = await render(card({ variants: [] }), 'short');

    expect(details(html)).toEqual(['Bs 349,90', '']);
  });
}

function manyColorsCases(): void {
  it('con varios colores no nombra uno suelto: solo el resumen, sin cortarlo', async () => {
    const variants = ['Negro', 'Hueso', 'Vino'].map((color, i) => ({
      size: String(36 + i),
      color,
      sku: `SKU-${String(i)}`,
      price: '100.00',
      availability: 'in_stock' as const,
    }));

    for (const shape of ['tall', undefined] as const) {
      const html = await render(card({ variants }), shape);

      expect(html).toContain('3 colores · Tallas 36 a 38');
      expect(html).not.toContain('Hueso ·');
      expect(html).not.toContain('Negro · Talla');
      expect(html).not.toContain('line-clamp-1 h-5 text-sm leading-5 text-muted">3 colores');
    }
  });
}

function emptyLineCases(): void {
  it('con todo agotado reserva las dos líneas, vacías', async () => {
    const variants = card().variants.map((variant) => ({
      ...variant,
      availability: 'out' as const,
    }));

    expect(details(await render(card({ availability: 'out', variants }), 'tall'))).toEqual([
      '',
      '',
    ]);
  });
}

function priorityCases(): void {
  it('con priority carga de inmediato y sin priority queda diferida, sin fetchpriority "auto"', async () => {
    const lazy = await render(card(), 'tall');
    const eager = (await AstroContainer.create()).renderToString(ProductCard, {
      props: { product: card(), shape: 'tall', priority: true },
    });

    expect(lazy).toContain('loading="lazy"');
    expect(lazy).not.toContain('fetchpriority');
    expect(await eager).toContain('fetchpriority="high"');
  });
}

describe('ProductCard: imágenes por forma', imageCases);
describe('ProductCard: contenido en las dos formas', contentCases);
describe('ProductCard: varios colores', manyColorsCases);
describe('ProductCard: líneas vacías', emptyLineCases);
describe('ProductCard: prioridad', priorityCases);
