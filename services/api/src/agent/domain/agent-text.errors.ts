import { FieldValidationError, NotFoundError } from '../../shared/domain/errors/domain.error.js';
import {
  BUSINESS_TEXT_KEYS,
  type BusinessTextKey,
  MAX_BUSINESS_TEXT_LENGTH,
} from './agent-values.js';

export class UnknownAgentTextError extends NotFoundError {
  constructor() {
    super('El texto no existe');
  }
}

// La clave de la ruta: una de las seis o 404.
export function parseBusinessTextKey(raw: string): BusinessTextKey {
  const found = BUSINESS_TEXT_KEYS.find((key) => key === raw);
  if (!found) throw new UnknownAgentTextError();
  return found;
}

// El texto: de 1 a 4000 caracteres tras recortar, o 422 en `body`.
export function parseBusinessTextBody(raw: string): string {
  const body = raw.trim();
  if (body.length === 0 || body.length > MAX_BUSINESS_TEXT_LENGTH) {
    const message = `El texto debe tener entre 1 y ${String(MAX_BUSINESS_TEXT_LENGTH)} caracteres`;
    throw new FieldValidationError([{ field: 'body', message }]);
  }
  return body;
}
