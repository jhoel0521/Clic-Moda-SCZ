import { describe, expect, it } from 'vitest';
import type { Photo } from './catalog';
import { colorFirst, photoForColor, sameColor } from './color-photo';

const NONE = null;
const photo = (name: string, color: string | null): Photo => ({
  alt: name,
  card: `/m/${name}/card.webp`,
  thumb: `/m/${name}/thumb.webp`,
  link: `/m/${name}/link.jpg`,
  color,
});
const names = (photos: Photo[]): string[] => photos.map((item) => item.alt);

// La misma tabla de casos de D12 que recorre la prueba de la API: fotos en orden, color pedido, posición elegida.
const TABLE: [string, (string | null)[], string | null, number | null][] = [
  ['Negro, Beige | beige', ['Negro', 'Beige'], 'beige', 2],
  ['Negro, Beige | «beige »', ['Negro', 'Beige'], 'beige ', 2],
  ['Negro, Beige, Beige | Beige', ['Negro', 'Beige', 'Beige'], 'Beige', 2],
  ['Negro, sin color | Rojo', ['Negro', NONE], 'Rojo', 2],
  ['Negro, Beige | Rojo', ['Negro', 'Beige'], 'Rojo', 1],
  ['Café, Cafe | Cafe', ['Café', 'Cafe'], 'Cafe', 2],
  ['Negro, sin color | ninguno', ['Negro', NONE], NONE, 2],
  ['ninguna | Negro', [], 'Negro', null],
];

describe('photoForColor: tabla de D12', () => {
  it.each(TABLE)('%s', (_name, colors, wanted, position) => {
    const photos = colors.map((color, i) => photo(`f${String(i + 1)}`, color));
    const chosen = photoForColor(photos, wanted);
    expect(chosen?.alt ?? null).toBe(position === null ? null : `f${String(position)}`);
  });
});

describe('sameColor', () => {
  it('ignora mayúsculas y espacios al borde, no tildes, y dos nulos no son iguales', () => {
    expect(sameColor(' Beige', 'beige ')).toBe(true);
    expect(sameColor('Café', 'Cafe')).toBe(false);
    expect(sameColor(null, null)).toBe(false);
    expect(sameColor('Negro', null)).toBe(false);
  });
});

describe('colorFirst', () => {
  const photos = [photo('a', 'Negro'), photo('b', 'Beige'), photo('c', null), photo('d', 'Beige')];

  it('pone primero todas las fotos del color y después el resto, cada grupo en su orden', () => {
    expect(names(colorFirst(photos, 'beige'))).toEqual(['b', 'd', 'a', 'c']);
  });

  it('sin fotos de ese color, o sin color, deja el orden como estaba', () => {
    expect(names(colorFirst(photos, 'Rojo'))).toEqual(['a', 'b', 'c', 'd']);
    expect(names(colorFirst(photos, null))).toEqual(['a', 'b', 'c', 'd']);
  });
});
