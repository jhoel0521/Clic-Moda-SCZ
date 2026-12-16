import { Injectable } from '@nestjs/common';
import {
  GetPublicProductQuery,
  ListPublicCatalogQuery,
} from '../../../catalog/application/dtos/public-catalog.dtos.js';
import { GetPublicProductUseCase } from '../../../catalog/application/use-cases/get-public-product.use-case.js';
import { ListPublicCatalogUseCase } from '../../../catalog/application/use-cases/list-public-catalog.use-case.js';
import { ProductNotFoundError } from '../../../catalog/domain/errors/catalog.errors.js';
import type { PublicSort } from '../../../catalog/domain/public-catalog.reader.port.js';
import type {
  CatalogLookup,
  ModelAvailability,
} from '../../application/ports/catalog-lookup.port.js';
import type { ModelSummary } from '../../domain/tool-results.js';

const MAX_RESULTS = 5;

// Un orden fijo para el modelo: tallas de menor a mayor (las que no son número, al final, por texto).
const bySize = (a: { size: string | null }, b: { size: string | null }): number =>
  Number(a.size ?? Infinity) - Number(b.size ?? Infinity) ||
  String(a.size).localeCompare(String(b.size));

// El catálogo público como lo lee el agente (D5): sobre los casos de uso públicos del catálogo, sin
// fotos, categorías ni descripción, y siempre el estado de disponibilidad, nunca la cantidad.
@Injectable()
export class CatalogLookupAdapter implements CatalogLookup {
  constructor(
    private readonly list: ListPublicCatalogUseCase,
    private readonly detail: GetPublicProductUseCase
  ) {}

  async search(query: string, size: string | null): Promise<ModelSummary[]> {
    const withSize = size !== null;
    const sizes = size === null ? [] : [size];
    const sort: PublicSort = 'new';
    const request = new ListPublicCatalogQuery(1, MAX_RESULTS, sort, withSize, [], sizes, query);
    const page = await this.list.execute(request);
    return page.items.map((item) => ({
      ...{ slug: item.slug, name: item.name, priceFrom: item.price },
      availability: item.availability,
    }));
  }

  async availability(slug: string): Promise<ModelAvailability | null> {
    try {
      const product = await this.detail.execute(new GetPublicProductQuery(slug));
      const variants = product.variants
        .map(({ sku, size, color, price, availability }) => ({
          ...{ sku, size, color, price, availability },
        }))
        .sort(bySize);
      return { name: product.name, slug: product.slug, variants };
    } catch (error) {
      if (error instanceof ProductNotFoundError) return null;
      throw error;
    }
  }
}
