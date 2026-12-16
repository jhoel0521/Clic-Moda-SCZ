import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type {
  LineDescription,
  LineDescriptionsPort,
} from '../../application/ports/line-descriptions.port.js';

const UUID_FORMAT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface DescriptionRow {
  id: string;
  product_name: string;
  slug: string;
  size: string;
  color: string | null;
  photo_id: string | null;
  photo_revision: number | null;
  photo_alt: string | null;
}

// Una sola consulta para todo el lote. La foto principal es la de menor posición cuya imagen existe y
// está publicada. No filtra por activo: un pedido viejo sigue mostrándose (D9).
const DESCRIBE = `
  SELECT v.id, p.name AS product_name, p.slug, v.size, v.color,
    ph.id AS photo_id, ph.revision AS photo_revision, ph.alt AS photo_alt
  FROM product_variants v
  JOIN products p ON p.id = v.product_id
  LEFT JOIN LATERAL (
    SELECT m.id, m.revision, m.alt
    FROM product_photos pp
    JOIN media_assets m ON m.id = pp.media_id AND m.published = true
    WHERE pp.product_id = p.id
    ORDER BY pp.position
    LIMIT 1
  ) ph ON true
  WHERE v.id = ANY($1::uuid[])`;

const toDescription = (row: DescriptionRow): LineDescription => ({
  variantId: row.id,
  productName: row.product_name,
  slug: row.slug,
  size: row.size,
  color: row.color,
  photo:
    row.photo_id === null
      ? null
      : { id: row.photo_id, revision: Number(row.photo_revision), alt: row.photo_alt ?? '' },
});

// Lectura SQL de solo lectura sobre tablas del catálogo y de imágenes (patrón `SqlCatalogPricing`, D9).
@Injectable()
export class SqlLineDescriptions implements LineDescriptionsPort {
  constructor(private readonly dataSource: DataSource) {}

  // Los ids que no son uuid se descartan antes de consultar: no están en el mapa.
  async describe(variantIds: readonly string[]): Promise<Map<string, LineDescription>> {
    const ids = variantIds.filter((id) => UUID_FORMAT.test(id));
    if (ids.length === 0) return new Map();
    const rows: DescriptionRow[] = await this.dataSource.query(DESCRIBE, [ids]);
    return new Map(rows.map((row) => [row.id, toDescription(row)]));
  }
}
