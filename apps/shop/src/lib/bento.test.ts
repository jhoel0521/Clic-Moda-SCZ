import { describe, expect, it } from 'vitest';
import { card } from '../test/api-stub';
import { bentoCategories, howToBuySteps } from './bento';
import type { Filters } from './catalog';

const filters = (...categories: [string, number][]): Filters => ({
  categories: categories.map(([name, count]) => ({
    name,
    slug: name.toLowerCase().replaceAll(' ', '-'),
    count,
  })),
  sizes: [],
  colors: [],
  prices: [],
  total: 0,
  availableCount: 0,
});

const inCategory = (name: string, slug: string, photo = true) =>
  card({
    slug: `m-${slug}-${name}`,
    category: { name, slug },
    photo: photo
      ? {
          alt: name,
          card: `/m/${slug}/card.webp`,
          thumb: `/m/${slug}/thumb.webp`,
          link: '',
          color: null,
        }
      : null,
  });

function rankingCases(): void {
  it('5 categorías dan las 4 con más modelos', () => {
    const five = filters(
      ['Botas', 9],
      ['Tacos', 7],
      ['Sandalias', 5],
      ['Zapatillas', 3],
      ['Pantuflas', 1]
    );

    expect(bentoCategories(five, []).map((item) => item.name)).toEqual([
      'Botas',
      'Tacos',
      'Sandalias',
      'Zapatillas',
    ]);
  });
}

function tieCases(): void {
  it('dos categorías con el mismo número salen en orden alfabético', () => {
    const tied = filters(
      ['Tacos', 4],
      ['Botas', 4],
      ['Sandalias', 4],
      ['Alpargatas', 4],
      ['Ballet', 4]
    );

    expect(bentoCategories(tied, []).map((item) => item.name)).toEqual([
      'Alpargatas',
      'Ballet',
      'Botas',
      'Sandalias',
    ]);
  });
}

function emptyCases(): void {
  it('sin categorías, o sin respuesta de la API, da []', () => {
    expect(bentoCategories(filters(), [])).toEqual([]);
    expect(bentoCategories(null, [inCategory('Botas', 'botas')])).toEqual([]);
  });
}

function photoCases(): void {
  it('usa la foto del modelo más nuevo de cada categoría y enlaza al catálogo filtrado', () => {
    const newest = [
      inCategory('Tacos', 'tacos'),
      inCategory('Botas', 'botas'),
      inCategory('Tacos', 'tacos'),
    ];

    const [first] = bentoCategories(filters(['Tacos', 2]), newest);

    expect(first?.photo?.card).toBe('/m/tacos/card.webp');
    expect(first?.href).toBe('/catalogo?categoria=tacos');
  });

  it('SF Category without a photo: sin modelos entre los más nuevos, sale sin foto', () => {
    const [botas, tacos] = bentoCategories(filters(['Botas', 5], ['Tacos', 2]), [
      inCategory('Botas', 'botas'),
    ]);

    expect(botas?.photo).not.toBeNull();
    expect(tacos?.photo).toBeNull();
    expect(tacos?.name).toBe('Tacos');
  });

  it('si el modelo más nuevo no tiene foto, usa la del siguiente de esa categoría', () => {
    const newest = [inCategory('Botas', 'botas', false), inCategory('Botas', 'botas')];

    expect(bentoCategories(filters(['Botas', 2]), newest)[0]?.photo).not.toBeNull();
  });
}

function stepsCases(): void {
  it('los tres pasos de D6, en ese orden', () => {
    expect(howToBuySteps()).toEqual([
      'Elige el modelo, la talla y el color.',
      'Confirma tu pedido: los pares quedan apartados para ti.',
      'Paga por WhatsApp y elige entrega a domicilio o recojo.',
    ]);
  });

  it('no dicen «Consúltanos por WhatsApp» como forma de comprar', () => {
    expect(howToBuySteps().join(' ')).not.toContain('Consúltanos por WhatsApp');
  });
}

describe('bentoCategories: orden', rankingCases);
describe('bentoCategories: empates', tieCases);
describe('bentoCategories: sin datos', emptyCases);
describe('bentoCategories: fotos', photoCases);
describe('howToBuySteps', stepsCases);
