import { ValueObject } from '../../../shared/domain/value-object.js';
import { InvalidUnitsError } from '../errors/order.errors.js';

// Pares de una línea: un entero de 1 o más.
export class Units extends ValueObject<{ value: number }> {
  static of(n: number): Units {
    if (!Number.isInteger(n) || n < 1) throw new InvalidUnitsError();
    return new Units({ value: n });
  }

  get value(): number {
    return this.props.value;
  }
}
