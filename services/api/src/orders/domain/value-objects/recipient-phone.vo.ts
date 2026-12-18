import { ValueObject } from '../../../shared/domain/value-object.js';

// La misma forma E.164 que las cuentas y los contactos: `domain` no importa otro contexto.
const E164 = /^\+[1-9][0-9]{7,14}$/;

// Teléfono de quien recibe un envío, con código de país. Sin espacios ni guiones.
export class RecipientPhone extends ValueObject<{ value: string }> {
  // Nulo si no es un teléfono con código de país; quien llama decide el error.
  static parse(raw: string | null | undefined): RecipientPhone | null {
    if (typeof raw !== 'string') return null;
    const value = raw.trim().replace(/[\s-]/g, '');
    if (!E164.test(value)) return null;
    return new RecipientPhone({ value });
  }

  get value(): string {
    return this.props.value;
  }
}
