import { randomBytes } from 'node:crypto';
import { ValueObject } from '../../../shared/domain/value-object.js';
import { InvalidCartCodeError } from '../errors/order.errors.js';
import { ALPHABET, encodeBits, normalize } from './crockford.js';

const CODE_LENGTH = 8;
const BYTES = 5;
const VALID = new RegExp(`^[${ALPHABET}]{${CODE_LENGTH}}$`);

type RandomSource = (size: number) => Uint8Array;

// Código del carrito: 8 caracteres, 40 bits. Es la clave primaria del carrito (D9).
export class CartCode extends ValueObject<{ value: string }> {
  static generate(random: RandomSource = randomBytes): CartCode {
    return new CartCode({ value: encodeBits(random(BYTES), CODE_LENGTH) });
  }

  // Normaliza lo que la persona escribe: mayúsculas y las letras ambiguas (O a 0, I y L a 1).
  static parse(raw: string): CartCode {
    const value = normalize(raw.trim());
    if (!VALID.test(value)) throw new InvalidCartCodeError();
    return new CartCode({ value });
  }

  get value(): string {
    return this.props.value;
  }
}
