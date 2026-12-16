import { numberFromWords, readNumberWords } from './number-words.js';

describe('numberFromWords', () => {
  it.each([
    ['dos', 2],
    ['cero', 0],
    ['quince', 15],
    ['veintisiete', 27],
    ['treinta y siete', 37],
    ['cuarenta y uno', 41],
    ['cien', 100],
    ['ciento cinco', 105],
    ['doscientos ochenta', 280],
    ['trescientos cuarenta y nueve', 349],
    ['novecientos noventa y nueve', 999],
    ['quinientos', 500],
  ])('«%s» vale %d', (phrase, value) => {
    expect(numberFromWords(phrase)).toBe(value);
  });

  it.each([['hola'], ['un'], ['una'], ['treinta y'], ['doscientos y'], ['dos tres']])(
    '«%s» no es un número',
    (phrase) => {
      expect(numberFromWords(phrase)).toBeNull();
    }
  );
});

describe('readNumberWords', () => {
  it('una «y» suelta después de una centena o una decena es ilegible', () => {
    expect(readNumberWords(['doscientos', 'y', 'algo'], 0)).toEqual({
      kind: 'unreadable',
      length: 2,
    });
    expect(readNumberWords(['treinta', 'y', 'algo'], 0)).toEqual({ kind: 'unreadable', length: 2 });
  });

  it('lee desde la posición pedida y dice cuántas palabras usó', () => {
    expect(readNumberWords(['cuesta', 'treinta', 'y', 'siete', 'pesos'], 1)).toEqual({
      kind: 'number',
      value: 37,
      length: 3,
    });
  });

  it('«un» y «una» al principio son artículos, no números', () => {
    expect(readNumberWords(['un', 'par'], 0)).toBeNull();
    expect(readNumberWords(['una', 'persona'], 0)).toBeNull();
  });

  it('una palabra que no es número da nulo', () => {
    expect(readNumberWords(['bota'], 0)).toBeNull();
  });
});
