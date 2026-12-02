import { randomBytes } from 'node:crypto';
import { ValueObject } from '../../../shared/domain/value-object.js';
import { InvalidCartCodeError } from '../errors/order.errors.js';

// Base32 de Crockford: sin I, L, O ni U, para que nadie confunda un carácter al dictarlo.
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const CODE_LENGTH = 8;
const BYTES = 5;
const VALID = new RegExp(`^[${ALPHABET}]{${CODE_LENGTH}}$`);

type RandomSource = (size: number) => Uint8Array;

// Parte los bytes en grupos de 5 bits y da un carácter del alfabeto por grupo.
function encode(bytes: Uint8Array): string {
  const bits = Array.from(bytes, (byte) => byte.toString(2).padStart(8, '0')).join('');
  const groups = bits.match(/.{5}/g) ?? [];
  return groups.map((group) => ALPHABET[Number.parseInt(group, 2)]).join('');
}

// Código del carrito: 8 caracteres, 40 bits. Es la clave primaria del carrito (D9).
export class CartCode extends ValueObject<{ value: string }> {
  static generate(random: RandomSource = randomBytes): CartCode {
    return new CartCode({ value: encode(random(BYTES)) });
  }

  // Normaliza lo que la persona escribe: mayúsculas y las letras ambiguas (O a 0, I y L a 1).
  static parse(raw: string): CartCode {
    const value = raw.trim().toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1');
    if (!VALID.test(value)) throw new InvalidCartCodeError();
    return new CartCode({ value });
  }

  get value(): string {
    return this.props.value;
  }
}
