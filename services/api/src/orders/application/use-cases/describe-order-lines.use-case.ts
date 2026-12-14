import { Inject, Injectable } from '@nestjs/common';
import type { UseCase } from '../../../shared/application/use-case.js';
import type { DescribedLine } from '../dtos/order.dtos.js';
import { LINE_DESCRIPTIONS, type LineDescriptionsPort } from '../ports/line-descriptions.port.js';

// Una línea de pedido: la variante y el SKU con que se muestra si nadie la describe.
export interface LineToDescribe {
  readonly variantId: string;
  readonly sku: string;
}

// Describe las líneas de uno o varios pedidos con una sola llamada al puerto (D9). Devuelve un mapa por
// variante; la que el puerto no conoce sale con su SKU como nombre y el resto nulo.
@Injectable()
export class DescribeOrderLinesUseCase implements UseCase<
  readonly LineToDescribe[],
  Map<string, DescribedLine>
> {
  constructor(@Inject(LINE_DESCRIPTIONS) private readonly descriptions: LineDescriptionsPort) {}

  async execute(lines: readonly LineToDescribe[]): Promise<Map<string, DescribedLine>> {
    const ids = [...new Set(lines.map((line) => line.variantId))];
    const found = ids.length > 0 ? await this.descriptions.describe(ids) : new Map();
    const described = new Map<string, DescribedLine>();
    for (const { variantId, sku } of lines) {
      const { productName, slug, size, color, photo } = found.get(variantId) ?? absent(sku);
      described.set(variantId, { productName, slug, size, color, photo });
    }
    return described;
  }
}

const absent = (sku: string): DescribedLine => ({
  ...{ productName: sku, slug: null, size: null, color: null, photo: null },
});
