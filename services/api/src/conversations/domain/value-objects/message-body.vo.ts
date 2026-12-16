import { FieldValidationError } from '../../../shared/domain/errors/domain.error.js';
import { ValueObject } from '../../../shared/domain/value-object.js';
import { MAX_BODY_LENGTH } from './conversation-values.js';

// Texto de un mensaje: de 1 a 4096 caracteres tras recortar. Conserva los saltos de línea de dentro.
export class MessageBody extends ValueObject<{ value: string }> {
  static of(raw: string): MessageBody {
    const value = raw.trim();
    if (value.length === 0 || value.length > MAX_BODY_LENGTH) {
      const message = `El mensaje debe tener entre 1 y ${String(MAX_BODY_LENGTH)} caracteres`;
      throw new FieldValidationError([{ field: 'body', message }]);
    }
    return new MessageBody({ value });
  }

  get value(): string {
    return this.props.value;
  }
}
