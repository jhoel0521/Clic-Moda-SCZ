import type { PriceRange } from './price-brackets.js';

// Los filtros del catálogo público, los mismos para el listado y para los conteos de los filtros.
// Dentro de un grupo se suma (talla 36 O 37); entre grupos se cruza. Talla, color, precio y disponible se
// cumplen en la MISMA variante.
export interface CatalogCriteria {
  readonly categorySlugs: readonly string[];
  readonly sizes: readonly string[];
  // Claves de familia de color (ver `colorFamily`).
  readonly colorKeys: readonly string[];
  readonly priceRanges: readonly PriceRange[];
  readonly onlyAvailable: boolean;
  readonly text?: string;
}

export const NO_CRITERIA: CatalogCriteria = {
  categorySlugs: [],
  sizes: [],
  colorKeys: [],
  priceRanges: [],
  onlyAvailable: false,
};
