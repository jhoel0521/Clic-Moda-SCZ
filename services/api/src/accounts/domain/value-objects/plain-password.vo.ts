import { FieldValidationError } from '../../../shared/domain/errors/domain.error.js';
import { ValueObject } from '../../../shared/domain/value-object.js';

const MIN_LENGTH = 8;
const MAX_LENGTH = 128;

// Contraseña en claro: de 8 a 128 caracteres y sin recortar (los espacios cuentan).
export class PlainPassword extends ValueObject<{ value: string }> {
  static of(raw: string, field = 'password'): PlainPassword {
    if (raw.length < MIN_LENGTH || raw.length > MAX_LENGTH) {
      const message = 'La contraseña debe tener entre 8 y 128 caracteres';
      throw new FieldValidationError([{ field, message }]);
    }
    return new PlainPassword({ value: raw });
  }

  get value(): string {
    return this.props.value;
  }
}
