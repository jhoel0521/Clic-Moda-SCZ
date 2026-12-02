import { ValueObject } from '../../../shared/domain/value-object.js';
import { InvalidRefError } from '../errors/order.errors.js';

const FORMAT = /^[a-z0-9_-]{1,32}$/;

// Origen de la venta (por ejemplo, un Live): el mismo formato que `apps/shop/src/lib/ref.ts`.
export class Ref extends ValueObject<{ value: string }> {
  static of(raw: string): Ref {
    if (!FORMAT.test(raw)) throw new InvalidRefError();
    return new Ref({ value: raw });
  }

  get value(): string {
    return this.props.value;
  }
}
