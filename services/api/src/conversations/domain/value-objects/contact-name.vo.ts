import { ValueObject } from '../../../shared/domain/value-object.js';
import { MAX_NAME_LENGTH } from './conversation-values.js';

// eslint-disable-next-line no-control-regex
const CONTROLS = /[\u0000-\u001f\u007f]+/g;

// Nombre del perfil del contacto: sin controles ni espacios repetidos, hasta 80 caracteres.
// Un nombre vacío no es un error: el contacto simplemente no tiene nombre.
export class ContactName extends ValueObject<{ value: string }> {
  static parse(raw: string | null | undefined): ContactName | null {
    const clean = (raw ?? '').replace(CONTROLS, ' ').replace(/\s+/g, ' ').trim();
    if (clean.length === 0) return null;
    return new ContactName({ value: clean.slice(0, MAX_NAME_LENGTH).trim() });
  }

  get value(): string {
    return this.props.value;
  }
}
