import { ValueObject } from '../../../shared/domain/value-object.js';
import { cleanText } from './clean-text.js';

const MIN_LENGTH = 2;
const MAX_LENGTH = 60;

// Ciudad de destino de un envío por terminal: texto limpio de 2 a 60 caracteres.
export class DestinationCity extends ValueObject<{ value: string }> {
  // Nulo si el texto no es una ciudad válida; quien llama decide el error.
  static parse(raw: string | null | undefined): DestinationCity | null {
    if (typeof raw !== 'string') return null;
    const value = cleanText(raw);
    if (value.length < MIN_LENGTH || value.length > MAX_LENGTH) return null;
    return new DestinationCity({ value });
  }

  get value(): string {
    return this.props.value;
  }
}
