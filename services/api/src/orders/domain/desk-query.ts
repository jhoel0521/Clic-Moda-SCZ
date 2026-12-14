import { InvalidDeskQueryError } from './errors/order.errors.js';
import { OrderCode } from './value-objects/order-code.vo.js';

// Las tres formas en que el personal busca un pedido (D10 «Búsqueda»).
export type DeskSearch =
  | { kind: 'code'; number: number }
  | { kind: 'phone'; digits: string }
  | { kind: 'text'; text: string };

const MAX_LENGTH = 60;
const MIN_PHONE_DIGITS = 5;
const DIGITS_ONLY = /^\d+$/;

// Clasifica lo que escribió el personal: un código, 5 o más dígitos de un teléfono, o texto libre.
// Un número de 1 a 4 dígitos no es un código: se busca como texto.
export function classifyDeskQuery(raw: string): DeskSearch {
  const text = raw.trim();
  if (text.length === 0 || text.length > MAX_LENGTH) throw new InvalidDeskQueryError();
  const code = OrderCode.parse(text);
  if (code) return { kind: 'code', number: code.toNumber() };
  const digits = text.replace(/[\s\-+]/g, '');
  if (DIGITS_ONLY.test(digits) && digits.length >= MIN_PHONE_DIGITS) {
    return { kind: 'phone', digits };
  }
  return { kind: 'text', text };
}
