import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { PUBLISHED } from '../../../catalog/infrastructure/persistence/published.sql.js';
import type {
  CatalogPricingPort,
  VariantPricing,
} from '../../application/ports/catalog-pricing.port.js';

const UUID_FORMAT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface PricingRow {
  id: string;
  sku: string;
  product_name: string;
  size: string;
  color: string | null;
  price_cents: number;
  available: number;
  published: boolean;
}

// Una sola consulta para todas las variantes (sin N+1). Publicada es la misma condición que el
// catálogo público y, además, la variante pedida activa (D9).
const PRICE = `
  SELECT v.id, v.sku, p.name AS product_name, v.size, v.color, v.price_cents,
    COALESCE(s.on_hand - s.reserved, 0) AS available, (v.active AND ${PUBLISHED}) AS published
  FROM product_variants v
  JOIN products p ON p.id = v.product_id
  JOIN categories c ON c.id = p.category_id
  LEFT JOIN stock_levels s ON s.variant_id = v.id
  WHERE v.id = ANY($1::uuid[])`;

const toPricing = (row: PricingRow): VariantPricing => ({
  variantId: row.id,
  sku: row.sku,
  productName: row.product_name,
  size: row.size,
  color: row.color,
  priceCents: row.price_cents,
  available: Number(row.available),
  published: row.published,
});

// Lectura SQL de solo lectura sobre tablas del catálogo y del stock (patrón `SqlVariantLookup`, D1).
@Injectable()
export class SqlCatalogPricing implements CatalogPricingPort {
  constructor(private readonly dataSource: DataSource) {}

  // Los ids que no son uuid se descartan antes: no están en el mapa.
  async price(variantIds: string[]): Promise<Map<string, VariantPricing>> {
    const ids = variantIds.filter((id) => UUID_FORMAT.test(id));
    const rows: PricingRow[] = await this.dataSource.query(PRICE, [ids]);
    return new Map(rows.map((row) => [row.id, toPricing(row)]));
  }
}
