import { ValueObject } from '../../../shared/domain/value-object.js';
import { InvalidPhoneNumberError } from '../errors/customer.errors.js';

const E164 = /^\+[1-9][0-9]{7,14}$/;

// Teléfono en formato internacional (E.164), sin espacios ni guiones.
export class PhoneNumber extends ValueObject<{ value: string }> {
  static of(raw: string): PhoneNumber {
    const value = raw.replace(/[\s-]/g, '');
    if (!E164.test(value)) throw new InvalidPhoneNumberError();
    return new PhoneNumber({ value });
  }

  get value(): string {
    return this.props.value;
  }
}
