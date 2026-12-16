import { FieldValidationError } from '../../../shared/domain/errors/domain.error.js';
import { ValueObject } from '../../../shared/domain/value-object.js';

const E164 = /^\+[1-9][0-9]{7,14}$/;

// WhatsApp de la cuenta en formato internacional (E.164). La tienda lo normaliza antes de enviarlo.
export class AccountPhone extends ValueObject<{ value: string }> {
  static of(raw: string): AccountPhone {
    const value = raw.trim();
    if (!E164.test(value)) {
      const message = 'El WhatsApp debe llevar el código del país, por ejemplo +59171234567';
      throw new FieldValidationError([{ field: 'phone', message }]);
    }
    return new AccountPhone({ value });
  }

  get value(): string {
    return this.props.value;
  }
}
