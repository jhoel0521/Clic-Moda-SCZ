import { FieldValidationError } from '../../../shared/domain/errors/domain.error.js';
import { ValueObject } from '../../../shared/domain/value-object.js';

const MAX_LENGTH = 254;
const SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// El correo como se guarda y se busca: recortado y en minúsculas.
export const normalizeEmail = (raw: string): string => raw.trim().toLowerCase();

// Correo de una cuenta: normalizado, de hasta 254 caracteres y con forma `texto@texto.texto`.
export class AccountEmail extends ValueObject<{ value: string }> {
  static of(raw: string): AccountEmail {
    const value = normalizeEmail(raw);
    if (value.length > MAX_LENGTH || !SHAPE.test(value)) {
      throw new FieldValidationError([{ field: 'email', message: 'Escribe un correo válido' }]);
    }
    return new AccountEmail({ value });
  }

  get value(): string {
    return this.props.value;
  }
}
