import type { ModelSummary, VariantView } from '../../domain/tool-results.js';

export interface ModelAvailability {
  readonly name: string;
  readonly slug: string;
  readonly variants: readonly VariantView[];
}

// Lo que el agente lee del catálogo público (D5). Nunca devuelve existencias: solo el estado público.
export interface CatalogLookup {
  // Hasta 5 modelos que contienen el texto en su nombre; con `size`, solo los que tienen esa talla y
  // están disponibles.
  search(query: string, size: string | null): Promise<ModelSummary[]>;
  // Un modelo publicado con el estado de cada variante; nulo si no existe o no está publicado.
  availability(slug: string): Promise<ModelAvailability | null>;
}

export const CATALOG_LOOKUP = Symbol('CatalogLookup');
