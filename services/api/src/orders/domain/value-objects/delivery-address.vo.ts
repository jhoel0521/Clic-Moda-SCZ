import { ValueObject } from '../../../shared/domain/value-object.js';
import { cleanText } from './clean-text.js';

const MIN_LENGTH = 5;
const MAX_LENGTH = 300;

// Dirección de entrega de un pedido a domicilio: texto limpio de 5 a 300 caracteres. Es un dato
// personal: solo el personal la ve.
export class DeliveryAddress extends ValueObject<{ value: string }> {
  // Nulo si el texto no es una dirección válida; quien llama decide el error.
  static parse(raw: string | null | undefined): DeliveryAddress | null {
    if (typeof raw !== 'string') return null;
    const value = cleanText(raw);
    if (value.length < MIN_LENGTH || value.length > MAX_LENGTH) return null;
    return new DeliveryAddress({ value });
  }

  get value(): string {
    return this.props.value;
  }
}
