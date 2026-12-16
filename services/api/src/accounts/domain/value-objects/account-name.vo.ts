import { FieldValidationError } from '../../../shared/domain/errors/domain.error.js';
import { ValueObject } from '../../../shared/domain/value-object.js';

const MAX_LENGTH = 80;

// Nombre de la clienta: de 1 a 80 caracteres tras recortar.
export class AccountName extends ValueObject<{ value: string }> {
  static of(raw: string): AccountName {
    const value = raw.trim();
    if (value.length === 0 || value.length > MAX_LENGTH) {
      const message = 'El nombre debe tener entre 1 y 80 caracteres';
      throw new FieldValidationError([{ field: 'name', message }]);
    }
    return new AccountName({ value });
  }

  get value(): string {
    return this.props.value;
  }
}
