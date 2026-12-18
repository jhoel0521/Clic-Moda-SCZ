import { ValueObject } from '../../../shared/domain/value-object.js';
import { cleanText } from './clean-text.js';

// Largos máximos de los textos que escribe el equipo de despacho (D1, D7).
export const NOTE_MAX = 300;
export const TRACKING_MAX = 200;
export const RECIPIENT_NAME_MAX = 80;

// Texto corto de despacho (nota, seguimiento, quién recibe, nota de un problema o de un cierre): sin
// caracteres de control ni espacios de más, y de `min` a `max` caracteres.
export class DispatchText extends ValueObject<{ value: string }> {
  // Nulo si el texto no cabe en el largo pedido; quien llama decide el error.
  static parse(raw: string | null | undefined, max: number, min = 1): DispatchText | null {
    if (typeof raw !== 'string') return null;
    const value = cleanText(raw);
    if (value.length < min || value.length > max) return null;
    return new DispatchText({ value });
  }

  get value(): string {
    return this.props.value;
  }
}
