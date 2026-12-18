import type { Photo } from './catalog';

// Qué foto va con un color (D12). Mismo color: iguales sin distinguir mayúsculas ni espacios al borde; las
// tildes sí cuentan («Café» no es «Cafe»). Dos nulos no son el mismo color.
export function sameColor(a: string | null, b: string | null): boolean {
  if (a === null || b === null) return false;
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

// La foto de un color: 1) la primera del mismo color; 2) la primera sin color; 3) la primera. Sin fotos, ninguna.
// La misma regla vive en la API (`photoForColor` de pedidos) y las dos pruebas recorren la misma tabla.
export function photoForColor(photos: readonly Photo[], color: string | null): Photo | null {
  return (
    photos.find((photo) => sameColor(photo.color, color)) ??
    photos.find((photo) => photo.color === null) ??
    photos[0] ??
    null
  );
}

// Todas las fotos del color primero y después el resto, cada grupo en su orden. Sin ninguna de ese color,
// el orden queda igual (la galería no usa los pasos 2 y 3 de la regla).
export function colorFirst(photos: readonly Photo[], color: string | null): Photo[] {
  const mine = photos.filter((photo) => sameColor(photo.color, color));
  return [...mine, ...photos.filter((photo) => !sameColor(photo.color, color))];
}
