// Base32 de Crockford: sin I, L, O ni U, para que nadie confunda un carácter al dictarlo.
export const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

// Parte los bytes en grupos de 5 bits y da un carácter del alfabeto por grupo.
// Toma los primeros `chars × 5` bits; los bytes deben alcanzar.
export function encodeBits(bytes: Uint8Array, chars: number): string {
  const bits = Array.from(bytes, (byte) => byte.toString(2).padStart(8, '0')).join('');
  const groups = bits.slice(0, chars * 5).match(/.{5}/g) ?? [];
  return groups.map((group) => ALPHABET[Number.parseInt(group, 2)]).join('');
}

// Lo que la persona escribe: mayúsculas y las letras ambiguas (O a 0, I y L a 1).
export function normalize(raw: string): string {
  return raw.toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1');
}
