import { randomBytes } from 'node:crypto';
import { ValueObject } from '../../../shared/domain/value-object.js';
import { ALPHABET, encodeBits, normalize } from './crockford.js';

const CODE_LENGTH = 10;
const BYTES = 7;
const VALID = new RegExp(`^[${ALPHABET}]{${CODE_LENGTH}}$`);

type RandomSource = (size: number) => Uint8Array;

// Código de enlace del pedido: 10 caracteres, 50 bits. Va en la dirección y nadie lo adivina (D8).
export class OrderLinkCode extends ValueObject<{ value: string }> {
  static generate(random: RandomSource = randomBytes): OrderLinkCode {
    return new OrderLinkCode({ value: encodeBits(random(BYTES), CODE_LENGTH) });
  }

  // Un texto sin la forma da null: la ruta no lo distingue de un pedido que no existe.
  static parse(raw: string): OrderLinkCode | null {
    const value = normalize(raw.trim());
    return VALID.test(value) ? new OrderLinkCode({ value }) : null;
  }

  // Para reconstruir uno ya guardado, que ya cumple la forma.
  static of(value: string): OrderLinkCode {
    const code = OrderLinkCode.parse(value);
    if (!code) throw new Error('Código de enlace guardado con una forma inválida');
    return code;
  }

  get value(): string {
    return this.props.value;
  }
}
