import { stripAccents } from './text-normal.js';

export interface ContactData {
  readonly phone: string;
  readonly name: string | null;
}

export const PHONE_MASK = '[teléfono]';
export const NAME_MASK = '[nombre]';

const DIGIT_RUN = /\d(?:[ .-]{0,2}\d)*/g;
const MIN_NAME_WORD = 3;

// Posiciones (en el texto) de cada dígito de una racha.
function digitPositions(run: string): number[] {
  const positions: number[] = [];
  for (let i = 0; i < run.length; i++) if (/\d/.test(run[i])) positions.push(i);
  return positions;
}

// Reemplaza en una racha de dígitos cada aparición de los 8 últimos del teléfono, con o sin «591» antes.
function maskRun(run: string, last8: string): string {
  const digits = run.replace(/\D/g, '');
  const positions = digitPositions(run);
  let out = '';
  let cursor = 0;
  for (let from = digits.indexOf(last8); from >= 0; from = digits.indexOf(last8, from + 8)) {
    const prefixed = digits.slice(Math.max(0, from - 3), from) === '591' && from >= 3;
    const first = positions[prefixed ? from - 3 : from];
    if (first < cursor) continue;
    out += run.slice(cursor, first) + PHONE_MASK;
    cursor = positions[from + 7] + 1;
  }
  return out + run.slice(cursor);
}

function redactPhone(text: string, phone: string): string {
  const last8 = phone.replace(/\D/g, '').slice(-8);
  if (last8.length < 8) return text;
  const masked = text.replace(DIGIT_RUN, (run) => maskRun(run, last8));
  return masked.replace(/\+?\[teléfono\]/g, PHONE_MASK);
}

const plain = (word: string): string => stripAccents(word).toLowerCase();

function redactName(text: string, name: string | null): string {
  const words = (name ?? '').split(/\s+/).map(plain);
  const known = new Set(words.filter((word) => word.length >= MIN_NAME_WORD));
  if (known.size === 0) return text;
  return text.replace(/\p{L}+/gu, (word) => (known.has(plain(word)) ? NAME_MASK : word));
}

// Reemplaza el teléfono del contacto (en cualquiera de sus formas) y cada palabra de su nombre de tres
// letras o más, sin importar mayúsculas ni tildes (D4). Función pura.
export function redactContact(text: string, contact: ContactData): string {
  return redactName(redactPhone(text, contact.phone), contact.name);
}
