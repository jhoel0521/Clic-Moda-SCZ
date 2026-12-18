import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { ShelfLocationsPort } from '../../application/ports/shelf-locations.port.js';

const UUID_FORMAT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// El estante de cada variante, en una sola consulta para todo el lote. Una variante sin fila no aparece.
const LOCATE = `
  SELECT variant_id, location
  FROM stock_levels
  WHERE variant_id = ANY($1::uuid[])`;

// Lectura SQL de solo lectura sobre `stock_levels`, de `inventory` (patrón `SqlLineDescriptions`): `orders`
// no importa código de ese contexto.
@Injectable()
export class SqlShelfLocations implements ShelfLocationsPort {
  constructor(private readonly dataSource: DataSource) {}

  // Los ids que no son uuid se descartan antes de consultar: su entrada es null.
  async locate(variantIds: readonly string[]): Promise<Map<string, string | null>> {
    const found = new Map<string, string | null>(variantIds.map((id) => [id, null]));
    const ids = [...new Set(variantIds.filter((id) => UUID_FORMAT.test(id)))];
    if (ids.length === 0) return found;
    const rows: { variant_id: string; location: string | null }[] = await this.dataSource.query(
      LOCATE,
      [ids]
    );
    for (const row of rows) found.set(row.variant_id, row.location);
    return found;
  }
}
