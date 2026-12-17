// Mismo color: iguales sin distinguir mayúsculas ni espacios al borde; las tildes cuentan; dos nulos no son
// el mismo color. Es la misma regla que `sameColor` del catálogo, escrita aquí porque `orders` no importa
// el dominio de `catalog`.
const sameColor = (a: string | null, b: string | null): boolean =>
  a !== null && b !== null && a.trim().toLowerCase() === b.trim().toLowerCase();

// La foto de una línea (D12), entre las fotos publicadas del producto en orden: 1) la primera del mismo color
// que la línea; 2) la primera sin color; 3) la primera. Sin fotos, ninguna.
export function photoForColor<T extends { readonly color: string | null }>(
  photos: readonly T[],
  color: string | null
): T | null {
  return (
    photos.find((photo) => sameColor(photo.color, color)) ??
    photos.find((photo) => photo.color === null) ??
    photos[0] ??
    null
  );
}
