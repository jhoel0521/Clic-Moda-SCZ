// El color de una variante es texto libre ("negro", "Negro charol", "café chocolate", "animal print").
// Para filtrar se agrupa por FAMILIA: si la primera palabra es un color base conocido, la familia es esa
// palabra; si no, es el texto completo. Función pura: sin distinguir mayúsculas, tildes ni espacios de más.
export interface ColorFamily {
  // Identificador estable para la URL: minúsculas, sin tildes, con guiones.
  readonly key: string;
  // Para mostrar: empieza con mayúscula y conserva la tilde.
  readonly name: string;
}

// Color base -> cómo se escribe (con tilde). La clave se calcula sin tilde.
const BASE_COLORS = [
  ...['negro', 'blanco', 'hueso', 'beige', 'nude', 'arena', 'caqui', 'camel', 'café', 'marrón'],
  ...['vino', 'rojo', 'rosa', 'rosado', 'fucsia', 'naranja', 'amarillo', 'mostaza', 'verde'],
  ...['celeste', 'azul', 'morado', 'lila', 'gris', 'plateado', 'dorado', 'cobre', 'crema'],
  ...['turquesa', 'violeta', 'guinda', 'coral', 'bronce', 'salmón', 'durazno', 'champagne'],
];

const stripAccents = (text: string): string => text.normalize('NFD').replace(/\p{M}/gu, '');

const squash = (text: string): string => text.trim().replace(/\s+/g, ' ').toLowerCase();

// Slug estable: sin tildes, solo letras y números separados por un guion.
export const slugify = (text: string): string =>
  stripAccents(squash(text))
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const BASE_BY_KEY = new Map(BASE_COLORS.map((word) => [slugify(word), word]));

const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

// La familia del color, o null si no hay color (una variante sin color no crea opción).
export function colorFamily(color: string | null | undefined): ColorFamily | null {
  const text = squash(color ?? '');
  if (!text) return null;
  const first = text.split(' ')[0] ?? '';
  const base = BASE_BY_KEY.get(slugify(first));
  if (base) return { key: slugify(base), name: capitalize(base) };
  const key = slugify(text);
  return key ? { key, name: capitalize(text) } : null;
}

// Clave de una opción pedida en la URL ("Café" y "cafe" son la misma).
export const colorKeyOf = (raw: string): string => slugify(raw);
