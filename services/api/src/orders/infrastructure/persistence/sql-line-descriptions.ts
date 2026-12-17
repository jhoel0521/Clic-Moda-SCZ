import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type {
  LineDescription,
  LineDescriptionsPort,
} from '../../application/ports/line-descriptions.port.js';
import { photoForColor } from '../../application/support/photo-for-color.js';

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
  photo_color: string | null;
}

// Una sola consulta para todo el lote: cada variante con TODAS las fotos publicadas de su producto, en
// orden (una fila por foto; una sin fotos trae una fila con la foto nula). Una foto es publicada si su imagen
// existe y está publicada. La foto de la línea se elige en código con `photoForColor`. No filtra por activo:
// un pedido viejo sigue mostrándose (D9).
const DESCRIBE = `
  SELECT v.id, p.name AS product_name, p.slug, v.size, v.color,
    ph.id AS photo_id, ph.revision AS photo_revision, ph.alt AS photo_alt, ph.color AS photo_color
  FROM product_variants v
  JOIN products p ON p.id = v.product_id
  LEFT JOIN (
    SELECT pp.product_id, pp.position, pp.color, m.id, m.revision, m.alt
    FROM product_photos pp
    JOIN media_assets m ON m.id = pp.media_id AND m.published = true
  ) ph ON ph.product_id = p.id
  WHERE v.id = ANY($1::uuid[])
  ORDER BY v.id, ph.position`;

interface ShownPhoto {
  readonly id: string;
  readonly revision: number;
  readonly alt: string;
  readonly color: string | null;
}

const photoOf = (row: DescriptionRow): ShownPhoto[] =>
  row.photo_id === null
    ? []
    : [
        {
          id: row.photo_id,
          revision: Number(row.photo_revision),
          alt: row.photo_alt ?? '',
          color: row.photo_color,
        },
      ];

// Junta las filas de cada variante y elige su foto según el color de la variante.
function toDescriptions(rows: DescriptionRow[]): Map<string, LineDescription> {
  const photos = new Map<string, ShownPhoto[]>();
  for (const row of rows) photos.set(row.id, [...(photos.get(row.id) ?? []), ...photoOf(row)]);
  return new Map(
    rows.map((row) => {
      const shown = photoForColor(photos.get(row.id) ?? [], row.color);
      const photo = shown && { id: shown.id, revision: shown.revision, alt: shown.alt };
      const description: LineDescription = {
        variantId: row.id,
        productName: row.product_name,
        slug: row.slug,
        size: row.size,
        color: row.color,
        photo,
      };
      return [row.id, description];
    })
  );
}

// Lectura SQL de solo lectura sobre tablas del catálogo y de imágenes (patrón `SqlCatalogPricing`, D9).
@Injectable()
export class SqlLineDescriptions implements LineDescriptionsPort {
  constructor(private readonly dataSource: DataSource) {}

  // Los ids que no son uuid se descartan antes de consultar: no están en el mapa.
  async describe(variantIds: readonly string[]): Promise<Map<string, LineDescription>> {
    const ids = variantIds.filter((id) => UUID_FORMAT.test(id));
    if (ids.length === 0) return new Map();
    const rows: DescriptionRow[] = await this.dataSource.query(DESCRIBE, [ids]);
    return toDescriptions(rows);
  }
}
