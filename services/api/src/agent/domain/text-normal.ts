// Quita las tildes y las marcas combinadas de un texto (ñ queda como n).
export function stripAccents(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '');
}
