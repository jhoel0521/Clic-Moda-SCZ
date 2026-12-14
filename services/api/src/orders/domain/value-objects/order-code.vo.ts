import { ValueObject } from '../../../shared/domain/value-object.js';
import { InvalidOrderNumberError } from '../errors/order.errors.js';

// Las 24 letras sin I ni O, para que nadie confunda un carácter al dictarlo (D1).
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const BASE = LETTERS.length;
const SERIES_SIZE = 9999;
const READABLE = /^([A-HJ-NP-Z]{1,2})(\d{1,4})$/;

// Serie `k` (desde 0) en numeración biyectiva de base 24: A..Z, AA..ZZ, AAA...
function seriesLetters(index: number): string {
  let rest = index + 1;
  let letters = '';
  while (rest > 0) {
    rest -= 1;
    letters = LETTERS[rest % BASE] + letters;
    rest = Math.floor(rest / BASE);
  }
  return letters;
}

// Inversa de `seriesLetters` para las letras ya validadas.
function seriesIndex(letters: string): number {
  let value = 0;
  for (const letter of letters) value = value * BASE + LETTERS.indexOf(letter) + 1;
  return value - 1;
}

// Código legible del pedido: sale de su número, sin guardarse aparte (D1).
export class OrderCode extends ValueObject<{ number: number }> {
  static fromNumber(n: number): OrderCode {
    if (!Number.isInteger(n) || n < 1) throw new InvalidOrderNumberError();
    return new OrderCode({ number: n });
  }

  // Lee un código escrito con soltura; devuelve null si el texto no es un código.
  static parse(raw: string): OrderCode | null {
    const match = READABLE.exec(raw.trim().toUpperCase().replace(/[\s-]/g, ''));
    if (!match) return null;
    const position = Number(match[2]);
    if (position < 1 || position > SERIES_SIZE) return null;
    return new OrderCode({ number: seriesIndex(match[1]) * SERIES_SIZE + position });
  }

  toNumber(): number {
    return this.props.number;
  }

  toString(): string {
    const n = this.props.number - 1;
    const position = (n % SERIES_SIZE) + 1;
    return `${seriesLetters(Math.floor(n / SERIES_SIZE))}-${String(position).padStart(4, '0')}`;
  }
}
