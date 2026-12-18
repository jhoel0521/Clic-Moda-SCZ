import { randomUUID } from 'node:crypto';
import type { ShelfLocationsPort } from '../application/ports/shelf-locations.port.js';

// El stock de una variante sembrada: su estante (null = fila de stock sin estante), o `null` si la
// variante no tiene fila de stock.
export type ShelfStock = { location: string | null } | null;

// El mundo del contrato: el puerto y la forma de dar de alta una variante con ese stock; devuelve su id.
export interface ShelfWorld {
  port: ShelfLocationsPort;
  seed(stock: ShelfStock): Promise<string>;
}
type Factory = () => Promise<ShelfWorld> | ShelfWorld;

function locateCases(make: Factory): void {
  it('DB «Item with its shelf»: la variante con estante trae «B-3»', async () => {
    const world = await make();
    const id = await world.seed({ location: 'B-3' });

    expect((await world.port.locate([id])).get(id)).toBe('B-3');
  });

  it('una variante con fila de stock y sin estante trae null', async () => {
    const world = await make();
    const id = await world.seed({ location: null });
    const found = await world.port.locate([id]);

    expect([found.has(id), found.get(id)]).toEqual([true, null]);
  });

  it('una variante sin fila de stock trae null', async () => {
    const world = await make();
    const id = await world.seed(null);
    const found = await world.port.locate([id]);

    expect([found.has(id), found.get(id)]).toEqual([true, null]);
  });
}

function batchCases(make: Factory): void {
  it('un lote trae una entrada por variante pedida, con su estante o null', async () => {
    const world = await make();
    const shelved = await world.seed({ location: 'A-1' });
    const bare = await world.seed(null);
    const other = await world.seed({ location: 'C-2' });
    const found = await world.port.locate([shelved, bare, other, shelved]);

    expect([...found.keys()].sort()).toEqual([shelved, bare, other].sort());
    expect([found.get(shelved), found.get(bare), found.get(other)]).toEqual(['A-1', null, 'C-2']);
  });

  it('un id desconocido y uno que no es uuid traen null, sin error', async () => {
    const world = await make();
    const known = await world.seed({ location: 'A-1' });
    const [unknown, notUuid] = [randomUUID(), 'no-es-uuid'];
    const found = await world.port.locate([known, unknown, notUuid]);

    expect([found.get(known), found.get(unknown), found.get(notUuid)]).toEqual(['A-1', null, null]);
  });

  it('una lista vacía trae un mapa vacío', async () => {
    const world = await make();

    expect((await world.port.locate([])).size).toBe(0);
  });
}

// Contrato del puerto ShelfLocationsPort: lo cumplen el fake y `SqlShelfLocations` con Postgres.
export function shelfLocationsContract(label: string, make: Factory): void {
  describe(`ShelfLocationsPort (${label})`, () => {
    locateCases(make);
    batchCases(make);
  });
}
