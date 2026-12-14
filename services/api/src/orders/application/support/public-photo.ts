import type { PublicPhoto } from '../dtos/public-order.dtos.js';

// La foto de una línea con las URL de la tienda, que sirve las fotos en `/m/…` (D5); nula sin foto.
export function publicPhoto(
  photo: { readonly id: string; readonly revision: number; readonly alt: string } | null
): PublicPhoto | null {
  if (photo === null) return null;
  const base = `/m/${photo.id}`;
  return {
    alt: photo.alt,
    thumb: `${base}/thumb-${photo.revision}.webp`,
    card: `${base}/card-${photo.revision}.webp`,
  };
}
