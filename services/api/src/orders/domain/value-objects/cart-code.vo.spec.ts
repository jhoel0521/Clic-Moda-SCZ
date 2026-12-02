import { InvalidCartCodeError } from '../errors/order.errors.js';
import { CartCode } from './cart-code.vo.js';

const ALPHABET = /^[0-9A-HJKMNP-TV-Z]{8}$/;

describe('CartCode', () => {
  it('las letras ambiguas y las minúsculas dan el mismo código', () => {
    expect(CartCode.parse('abcdoefi').equals(CartCode.parse('ABCD0EF1'))).toBe(true);
    expect(CartCode.parse('ABCDEFGL').value).toBe('ABCDEFG1');
  });

  it('recorta los espacios', () => {
    expect(CartCode.parse('  abcd0ef1 ').value).toBe('ABCD0EF1');
  });

  it.each(['', 'ABC', 'ABCD0EF12', 'ABCD0EFU', 'ABCD0E-1'])('rechaza "%s"', (raw) => {
    expect(() => CartCode.parse(raw)).toThrow(InvalidCartCodeError);
  });
});

describe('CartCode.generate', () => {
  it('un código generado tiene 8 caracteres del alfabeto', () => {
    for (let n = 0; n < 50; n++) expect(CartCode.generate().value).toMatch(ALPHABET);
  });

  it('con bytes fijos da un valor fijo', () => {
    const bytes = (values: number[]) => () => Uint8Array.from(values);

    expect(CartCode.generate(bytes([0x00, 0x44, 0x32, 0x14, 0xc7])).value).toBe('01234567');
    expect(CartCode.generate(bytes([0xff, 0xff, 0xff, 0xff, 0xff])).value).toBe('ZZZZZZZZ');
    expect(CartCode.generate(bytes([0, 0, 0, 0, 0])).value).toBe('00000000');
  });

  it('pide 5 bytes al origen aleatorio', () => {
    const sizes: number[] = [];
    CartCode.generate((size) => {
      sizes.push(size);
      return new Uint8Array(size);
    });

    expect(sizes).toEqual([5]);
  });
});
