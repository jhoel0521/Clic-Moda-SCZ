import { Inject, Injectable } from '@nestjs/common';
import type { UseCase } from '../../../shared/application/use-case.js';
import {
  PUBLIC_CATALOG_READER,
  type PublicCatalogReader,
} from '../../domain/public-catalog.reader.port.js';
import { Money } from '../../domain/value-objects/money.vo.js';
import type { ListPublicFiltersQuery, PublicFiltersResult } from '../dtos/public-catalog.dtos.js';

// Filtros dinámicos del catálogo: cuántos modelos suma cada opción (categoría, talla, color, tramo de precio
// y «disponible») con los filtros de los OTROS grupos aplicados, y el total con todos.
@Injectable()
export class ListPublicFiltersUseCase implements UseCase<
  ListPublicFiltersQuery,
  PublicFiltersResult
> {
  constructor(@Inject(PUBLIC_CATALOG_READER) private readonly reader: PublicCatalogReader) {}

  async execute(query: ListPublicFiltersQuery): Promise<PublicFiltersResult> {
    const filters = await this.reader.filters(query);
    return {
      ...filters,
      prices: filters.prices.map((bracket) => ({
        min: Money.formatCents(bracket.minCents),
        max: Money.formatCents(bracket.maxCents),
        count: bracket.count,
      })),
    };
  }
}
