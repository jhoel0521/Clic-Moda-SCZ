import { Inject, Injectable } from '@nestjs/common';
import type { UseCase } from '../../../shared/application/use-case.js';
import {
  PUBLIC_CATALOG_READER,
  type PublicCatalogReader,
} from '../../domain/public-catalog.reader.port.js';

// El id del producto publicado con ese `slug`, o nulo si no existe o no está publicado. Lo usa la
// lista de deseos: el detalle público no expone ids.
@Injectable()
export class FindPublishedProductIdUseCase implements UseCase<
  string,
  { readonly productId: string } | null
> {
  constructor(@Inject(PUBLIC_CATALOG_READER) private readonly reader: PublicCatalogReader) {}

  async execute(slug: string): Promise<{ readonly productId: string } | null> {
    const product = await this.reader.findBySlug(slug);
    return product ? { productId: product.id } : null;
  }
}
