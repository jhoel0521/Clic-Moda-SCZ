import { photoForColor } from './photo-for-color.js';

// La tabla de casos de D12, fila por fila: las fotos solo traen su color y su lugar.
const at = (colors: (string | null)[]) => colors.map((color, place) => ({ color, place }));

const CASES: [string, (string | null)[], string | null, number | null][] = [
  ['Negro, Beige con beige', ['Negro', 'Beige'], 'beige', 1],
  ['Negro, Beige con «beige » y un espacio', ['Negro', 'Beige'], 'beige ', 1],
  ['Negro, Beige, Beige con Beige', ['Negro', 'Beige', 'Beige'], 'Beige', 1],
  ['Negro, sin color con Rojo', ['Negro', null], 'Rojo', 1],
  ['Negro, Beige con Rojo', ['Negro', 'Beige'], 'Rojo', 0],
  ['Café, Cafe con Cafe', ['Café', 'Cafe'], 'Cafe', 1],
  ['Negro, sin color sin color pedido', ['Negro', null], null, 1],
  ['ninguna foto con Negro', [], 'Negro', null],
];

describe('photoForColor (tabla de D12)', () => {
  it.each(CASES)('%s', (_name, colors, wanted, expected) => {
    const found = photoForColor(at(colors), wanted);

    expect(found?.place ?? null).toBe(expected);
  });
});
