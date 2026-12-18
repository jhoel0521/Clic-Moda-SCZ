// Lógica de la lista de fotos de un producto (pura, sin React). La primera foto es la principal.
// Cada foto lleva su color (`null` = todos los colores), como `{ mediaId, color }` en la API.
export const MAX_PHOTOS = 8;

export interface PhotoEntry {
  mediaId: string;
  color: string | null;
}

// Mueve la foto de `index` una posición (delta -1 sube, +1 baja). Fuera de rango no cambia nada.
export function move<T>(list: readonly T[], index: number, delta: -1 | 1): T[] {
  const target = index + delta;
  if (index < 0 || index >= list.length || target < 0 || target >= list.length) return [...list];
  const next = [...list];
  [next[index], next[target]] = [next[target] as T, next[index] as T];
  return next;
}

export const remove = (list: readonly PhotoEntry[], mediaId: string): PhotoEntry[] =>
  list.filter((item) => item.mediaId !== mediaId);

// Agrega al final (sin repetir y sin pasar del máximo), para todos los colores.
export function append(list: readonly PhotoEntry[], mediaId: string): PhotoEntry[] {
  if (list.some((item) => item.mediaId === mediaId) || list.length >= MAX_PHOTOS) return [...list];
  return [...list, { mediaId, color: null }];
}

// Cambia el color de la foto de `mediaId` (`null` = todos los colores).
export const setColor = (list: readonly PhotoEntry[], mediaId: string, color: string | null): PhotoEntry[] =>
  list.map((item) => (item.mediaId === mediaId ? { ...item, color } : item));

export const isDirty = (current: readonly PhotoEntry[], saved: readonly PhotoEntry[]): boolean =>
  current.length !== saved.length ||
  current.some((item, index) => item.mediaId !== saved[index]?.mediaId || item.color !== saved[index]?.color);

// Mismo color sin distinguir mayúsculas ni espacios al borde (las tildes sí cuentan), como la API.
export const colorKey = (color: string): string => color.trim().toLowerCase();

// Los colores que ofrece la lista: los de las variantes, sin repetir los que solo cambian en mayúsculas o en
// espacios al borde (se queda la primera escritura). Sin colores en el producto, la lista vacía: no se muestra.
export function colorOptions(variants: readonly { color: string | null }[]): string[] {
  const seen = new Map<string, string>();
  for (const { color } of variants) {
    const text = color?.trim();
    if (text && !seen.has(colorKey(text))) seen.set(colorKey(text), text);
  }
  return [...seen.values()];
}

// El valor de la lista para una foto: la opción que es el mismo color, o el color tal cual si ya no es del producto.
export function colorValue(color: string | null, options: readonly string[]): string {
  if (color === null) return '';
  return options.find((option) => colorKey(option) === colorKey(color)) ?? color;
}

// Texto que se anuncia a los lectores de pantalla tras cada cambio.
export const movedMessage = (position: number, total: number): string =>
  position === 1
    ? 'Foto movida a la posición 1: ahora es la principal'
    : `Foto movida a la posición ${position} de ${total}`;

// Errores de la API por foto: "photos.1" y "photos.1.color" → "Foto 2: …".
export function photoErrors(issues: readonly { field: string; message: string }[]): string[] {
  return issues.map((issue) => {
    const match = /^photos\.(\d+)(?:\.color)?$/.exec(issue.field);
    return match ? `Foto ${Number(match[1]) + 1}: ${issue.message}` : issue.message;
  });
}
