// Mismo color: iguales sin distinguir mayúsculas ni espacios al borde. Las tildes sí cuentan («Café» no es
// «Cafe»). Dos colores nulos no son el mismo color: «sin color» no es un color.
const key = (color: string): string => color.trim().toLowerCase();

export function sameColor(a: string | null, b: string | null): boolean {
  if (a === null || b === null) return false;
  return key(a) === key(b);
}
