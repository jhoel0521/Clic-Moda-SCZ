import { ValueObject } from '../../../shared/domain/value-object.js';
import { InvalidCustomerNameError } from '../errors/customer.errors.js';

const MAX_LENGTH = 80;

export class CustomerName extends ValueObject<{ value: string }> {
  static of(raw: string): CustomerName {
    const value = raw.trim();
    if (value.length === 0 || value.length > MAX_LENGTH) throw new InvalidCustomerNameError();
    return new CustomerName({ value });
  }

  get value(): string {
    return this.props.value;
  }
}
