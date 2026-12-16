import { Inject, Injectable } from '@nestjs/common';
import type { UseCase } from '../../../shared/application/use-case.js';
import {
  PUBLIC_CATALOG_READER,
  type PublicCatalogReader,
} from '../../domain/public-catalog.reader.port.js';
import type { PublicProductCardResult } from '../dtos/public-catalog.dtos.js';
import {
  CATALOG_MEDIA_REFERENCES,
  type MediaReferencesPort,
} from '../ports/media-references.port.js';
import { resolvePhotos, toCard } from '../support/to-public.js';

export interface ListPublicCardsQuery {
  readonly productIds: readonly string[];
}

// Las tarjetas públicas de esos productos, por id, con una lectura y una consulta de fotos para todos.
// Un producto no publicado o inexistente no está en el mapa.
@Injectable()
export class ListPublicCardsUseCase implements UseCase<
  ListPublicCardsQuery,
  Map<string, PublicProductCardResult>
> {
  constructor(
    @Inject(PUBLIC_CATALOG_READER) private readonly reader: PublicCatalogReader,
    @Inject(CATALOG_MEDIA_REFERENCES) private readonly media: MediaReferencesPort
  ) {}

  async execute(query: ListPublicCardsQuery): Promise<Map<string, PublicProductCardResult>> {
    if (query.productIds.length === 0) return new Map();
    const products = await this.reader.listByIds(query.productIds);
    const photos = await resolvePhotos(this.media, products);
    return new Map(
      products.map((product) => [product.id, toCard(product, photos.get(product.slug) ?? [])])
    );
  }
}
