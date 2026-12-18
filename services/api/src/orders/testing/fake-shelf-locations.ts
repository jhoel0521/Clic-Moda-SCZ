import type { ShelfLocationsPort } from '../application/ports/shelf-locations.port.js';

// Fake del puerto: la prueba pone el estante de una variante con `set`. Una variante que no se puso es
// como una sin fila de stock: su estante es null.
export class FakeShelfLocations implements ShelfLocationsPort {
  private readonly byVariant = new Map<string, string | null>();

  set(variantId: string, location: string | null): void {
    this.byVariant.set(variantId, location);
  }

  async locate(variantIds: readonly string[]): Promise<Map<string, string | null>> {
    return new Map(variantIds.map((id) => [id, this.byVariant.get(id) ?? null]));
  }
}
