import { FieldValidationError } from '../../../shared/domain/errors/domain.error.js';
import { ValueObject } from '../../../shared/domain/value-object.js';

const E164 = /^\+[1-9]\d{7,14}$/;

// Teléfono de quien escribe, en formato internacional (E.164).
export class ContactPhone extends ValueObject<{ value: string }> {
  static of(raw: string): ContactPhone {
    const value = raw.trim();
    if (!E164.test(value)) {
      const message = 'El teléfono debe llevar el código del país, por ejemplo +59171234567';
      throw new FieldValidationError([{ field: 'phone', message }]);
    }
    return new ContactPhone({ value });
  }

  get value(): string {
    return this.props.value;
  }
}
