import { stripAccents } from './text-normal.js';

// Pedir una persona o una llamada, sin tildes ni mayúsculas (D3 paso 1).
const PATTERNS: readonly RegExp[] = [
  /\bpersonas?\b/,
  /\bhablar con alguien\b/,
  /\bllamame\b/,
  /\bllamenme\b/,
  /\bhumano\b/,
];

export function asksForPerson(text: string): boolean {
  const plain = stripAccents(text).toLowerCase();
  return PATTERNS.some((pattern) => pattern.test(plain));
}
