import type { CardProduct, Filters, Photo } from './catalog';

// Datos de la portada en bento (shop-storefront-v2, D6): lógica pura, sin DOM.
export interface BentoCategory {
  name: string;
  slug: string;
  /** Enlace al catálogo filtrado por esa categoría. */
  href: string;
  /** Foto del modelo más nuevo de la categoría entre los modelos dados, o null. */
  photo: Photo | null;
}

export const MAX_BENTO_CATEGORIES = 4;

// Hasta 4 categorías: las de más modelos y, a igual número, en orden alfabético. Cada una lleva la foto de su
// modelo más nuevo (`newest` viene del más nuevo al más viejo); sin modelos entre los dados, sin foto.
export function bentoCategories(
  filters: Filters | null,
  newest: readonly CardProduct[]
): BentoCategory[] {
  const ranked = [...(filters?.categories ?? [])].sort(
    (a, b) => b.count - a.count || a.name.localeCompare(b.name, 'es')
  );
  return ranked.slice(0, MAX_BENTO_CATEGORIES).map(({ name, slug }) => ({
    name,
    slug,
    href: `/catalogo?categoria=${encodeURIComponent(slug)}`,
    photo: newest.find((product) => product.category.slug === slug && product.photo)?.photo ?? null,
  }));
}

const HOW_TO_BUY = [
  'Elige el modelo, la talla y el color.',
  'Confirma tu pedido: los pares quedan apartados para ti.',
  'Paga por WhatsApp y elige entrega a domicilio o recojo.',
] as const;

// Los tres pasos de la línea de venta, en orden.
export const howToBuySteps = (): readonly string[] => HOW_TO_BUY;
