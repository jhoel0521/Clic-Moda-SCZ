import type { PublicFilters } from './catalog-facets.js';
import type { CatalogCriteria } from './catalog-criteria.js';
import type { Money } from './value-objects/money.vo.js';

// Lectura del catálogo para el público. Devuelve SOLO lo vendible (producto, categoría y variante activos) y
// no contiene datos internos (costos, ubicaciones, niveles de reposición): `available` es el disponible de la
// variante y solo se usa dentro de la aplicación para decidir el estado; nunca sale tal cual.
export interface PublishedVariant {
  readonly sku: string;
  readonly size: string;
  readonly color: string | null;
  readonly price: Money;
  readonly available: number;
}

// Una foto publicada: la imagen y su color (nulo = vale para todos los colores).
export interface PublishedPhoto {
  readonly mediaId: string;
  readonly color: string | null;
}

export interface PublishedProduct {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly description: string | null;
  readonly categoryName: string;
  readonly categorySlug: string;
  // El menor precio entre sus variantes activas ("desde"); cada variante lleva el suyo.
  readonly price: Money;
  // Fotos en orden (la primera es la principal); pueden incluir imágenes ya borradas.
  readonly photos: readonly PublishedPhoto[];
  readonly variants: readonly PublishedVariant[];
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export type PublicSort = 'new' | 'price_asc' | 'price_desc';

export interface PublicListFilter extends CatalogCriteria {
  sort: PublicSort;
  page: number; // desde 1
  pageSize: number; // hasta 48
}

export type { PublicFilters };

export interface PublishedSlug {
  readonly slug: string;
  readonly updatedAt: Date;
}

export interface PublicCatalogReader {
  list(filter: PublicListFilter): Promise<{ items: PublishedProduct[]; total: number }>;
  findBySlug(slug: string): Promise<PublishedProduct | null>;
  // Los publicados de esos ids, con la misma regla que `findBySlug`; un id inactivo o inexistente se omite.
  listByIds(ids: readonly string[]): Promise<PublishedProduct[]>;
  // Conteos de modelos por opción para esos filtros (ver `computeFilters`); una consulta fija, sin N+1.
  filters(criteria: CatalogCriteria): Promise<PublicFilters>;
  slugs(): Promise<PublishedSlug[]>;
}

export const PUBLIC_CATALOG_READER = Symbol('PublicCatalogReader');
