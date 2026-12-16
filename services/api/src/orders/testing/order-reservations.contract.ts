import { randomUUID } from 'node:crypto';
import type { OrderReservationsPort } from '../application/ports/order-reservations.port.js';
import type { ReservationRef } from '../domain/events/order-events.js';
import type { ReservationSnapshot } from '../domain/reservation-snapshot.js';
import { collectionCases } from './order-reservations-collection.contract.js';
import { snap } from './order-builders.js';

// El mundo del contrato: el puerto y la forma de dejar las reservas de un titular tal como están (en
// producción son filas de `stock_reservations` y de `stock_commands`).
export interface ReservationsWorld {
  port: OrderReservationsPort;
  // Siembra las reservas; una con `salePending` lleva además un SELL pendiente.
  seed(holderRef: string, reservations: ReservationSnapshot[]): Promise<void>;
  // La referencia (reserva, variante y unidades) de una reserva sembrada.
  refOf(reservationId: string): Promise<ReservationRef>;
  // Encola el SELL de una reserva sembrada como lo hace inventario; devuelve cuántos comandos creó.
  enqueueSale(reservationId: string): Promise<number>;
  // Cuántos RELEASE existen para la reserva.
  releasesOf(reservationId: string): Promise<number>;
}
type Factory = () => Promise<ReservationsWorld> | ReservationsWorld;

const NOW = new Date('2026-12-02T10:00:00.000Z');
const at = (seconds: number): Date => new Date(NOW.getTime() + seconds * 1000);
const byId = (a: ReservationSnapshot, b: ReservationSnapshot): number =>
  a.reservationId.localeCompare(b.reservationId);

// Una reserva ACTIVE de la línea, que vence en 30 minutos.
const active = (lineNo: number, change: Partial<ReservationSnapshot> = {}): ReservationSnapshot =>
  snap(randomUUID(), lineNo, 'ACTIVE', { expiresAt: at(1800), ...change });

async function statuses(world: ReservationsWorld, holder: string): Promise<string[]> {
  const rows = await world.port.listByHolder(holder);
  return rows.sort(byId).map((row) => row.status);
}

function listCases(make: Factory): void {
  it('lee las reservas del titular con línea, estado, motivo, vencimientos, venta fallida y pendiente', async () => {
    const world = await make();
    const rows = [
      active(1),
      snap(randomUUID(), 2, 'FROZEN', { expiresAt: at(1800), frozenUntil: null }),
      snap(randomUUID(), 3, 'REJECTED', { rejectReason: 'INSUFFICIENT_STOCK' }),
      active(4, { saleFailed: true }),
      snap(randomUUID(), 5, 'FROZEN', { expiresAt: at(1800), salePending: true }),
    ];
    await world.seed('pedido-lectura-1', rows);

    const read = await world.port.listByHolder('pedido-lectura-1');
    expect(read.sort(byId)).toEqual([...rows].sort(byId));
  });

  it('trae las vigentes y las de intentos anteriores de la misma línea', async () => {
    const world = await make();
    const previous = snap(randomUUID(), 1, 'EXPIRED', { expiresAt: at(-60) });
    const current = active(1);
    await world.seed('pedido-lectura-2', [previous, current]);

    const read = await world.port.listByHolder('pedido-lectura-2');
    expect(read.sort(byId)).toEqual([previous, current].sort(byId));
  });
}

function listOtherCases(make: Factory): void {
  it('no trae las de otro titular y da una lista vacía sin filas', async () => {
    const world = await make();
    await world.seed('pedido-lectura-3', [active(1)]);

    expect(await world.port.listByHolder('pedido-lectura-4')).toEqual([]);
  });
}

function freezeOkCases(make: Factory): void {
  it('congela todas sin plazo', async () => {
    const world = await make();
    const rows = [active(1), active(2)];
    await world.seed('pedido-congelar-1', rows);
    const ids = rows.map((row) => row.reservationId);

    expect(await world.port.freezeAll('pedido-congelar-1', ids, NOW)).toBe(true);
    const read = await world.port.listByHolder('pedido-congelar-1');
    expect(read.map((row) => [row.status, row.frozenUntil])).toEqual([
      ['FROZEN', null],
      ['FROZEN', null],
    ]);
  });
}

function freezeEmptyCases(make: Factory): void {
  it('una lista vacía da true y los ids repetidos cuentan una vez', async () => {
    const world = await make();
    const row = active(1);
    await world.seed('pedido-congelar-2', [row]);
    const id = row.reservationId;

    expect(await world.port.freezeAll('pedido-congelar-2', [], NOW)).toBe(true);
    expect(await world.port.freezeAll('pedido-congelar-2', [id, id], NOW)).toBe(true);
    expect(await statuses(world, 'pedido-congelar-2')).toEqual(['FROZEN']);
  });
}

function freezeFrozenCases(make: Factory): void {
  it('una FROZEN cuenta como congelada, también la de antes con un plazo ya pasado', async () => {
    const world = await make();
    const old = snap(randomUUID(), 1, 'FROZEN', { expiresAt: at(1800), frozenUntil: at(-60) });
    const held = snap(randomUUID(), 2, 'FROZEN', { expiresAt: at(1800), frozenUntil: null });
    await world.seed('pedido-congelar-3', [old, held]);

    const ids = [old.reservationId, held.reservationId];
    expect(await world.port.freezeAll('pedido-congelar-3', ids, at(7 * 86400))).toBe(true);
    const read = await world.port.listByHolder('pedido-congelar-3');
    expect(read.map((row) => [row.status, row.frozenUntil?.getTime()])).toEqual([
      ['FROZEN', at(-60).getTime()],
      ['FROZEN', undefined],
    ]);
  });
}

// Lo que se siembra y se pide en un caso en que no se congela ninguna.
interface NoneFrozen {
  mine: ReservationSnapshot[];
  theirs?: ReservationSnapshot[];
  askFor: string[];
}

// Pide congelar y comprueba que da false y que las reservas del titular siguen como estaban.
async function expectNoneFrozen(make: Factory, holder: string, spec: NoneFrozen): Promise<void> {
  const world = await make();
  await world.seed(holder, spec.mine);
  if (spec.theirs) await world.seed(`${holder}-ajeno`, spec.theirs);

  expect(await world.port.freezeAll(holder, spec.askFor, NOW)).toBe(false);
  const before = [...spec.mine].sort(byId).map((row) => row.status);
  expect(await statuses(world, holder)).toEqual(before);
}

function freezeNoneCases(make: Factory): void {
  it('con una reserva de otro titular no congela ninguna', async () => {
    const [mine, theirs] = [active(1), active(1)];
    const askFor = [mine.reservationId, theirs.reservationId];

    await expectNoneFrozen(make, 'pedido-ninguna-1', { mine: [mine], theirs: [theirs], askFor });
  });

  it('con una reserva sin fila no congela ninguna', async () => {
    const mine = active(1);
    const askFor = [mine.reservationId, randomUUID()];

    await expectNoneFrozen(make, 'pedido-ninguna-2', { mine: [mine], askFor });
  });
}

function freezeClosedCases(make: Factory): void {
  it.each(['SOLD', 'RELEASED'] as const)(
    'con una reserva %s no congela ninguna',
    async (status) => {
      const [live, closed] = [active(1), snap(randomUUID(), 2, status, { expiresAt: at(1800) })];
      const askFor = [live.reservationId, closed.reservationId];

      await expectNoneFrozen(make, `pedido-ninguna-${status}`, { mine: [live, closed], askFor });
    }
  );

  it('una ACTIVE vencida no se congela', async () => {
    const late = active(1, { expiresAt: at(-1) });

    await expectNoneFrozen(make, 'pedido-ninguna-5', {
      mine: [late],
      askFor: [late.reservationId],
    });
  });
}

// Una reserva FROZEN de la línea 1, sembrada para el titular; devuelve su referencia.
async function frozenRef(
  world: ReservationsWorld,
  holder: string,
  extra: Partial<ReservationSnapshot> = {}
): Promise<ReservationRef> {
  const row = snap(randomUUID(), 1, 'FROZEN', { expiresAt: at(1800), ...extra });
  await world.seed(holder, [row]);
  return world.refOf(row.reservationId);
}

function blockCases(make: Factory): void {
  it('sin una venta pendiente bloquea, y un SELL encolado después no existe', async () => {
    const world = await make();
    const ref = await frozenRef(world, 'pedido-bloqueo-1');

    expect(await world.port.blockSales('pedido-bloqueo-1', [ref], NOW)).toBe(true);
    expect(await world.enqueueSale(ref.reservationId)).toBe(0);
  });

  it('con una venta pendiente da false y no cambia nada', async () => {
    const world = await make();
    const ref = await frozenRef(world, 'pedido-bloqueo-2', { salePending: true });

    expect(await world.port.blockSales('pedido-bloqueo-2', [ref], NOW)).toBe(false);
    const [read] = await world.port.listByHolder('pedido-bloqueo-2');
    expect([read?.status, read?.salePending]).toEqual(['FROZEN', true]);
  });

  it('una lista vacía da true', async () => {
    const world = await make();

    expect(await world.port.blockSales('pedido-bloqueo-3', [], NOW)).toBe(true);
  });
}

function releaseCases(make: Factory): void {
  it('releaseAll encola un RELEASE una sola vez', async () => {
    const world = await make();
    const ref = await frozenRef(world, 'pedido-liberar-1');

    await world.port.releaseAll('pedido-liberar-1', [ref], NOW);
    await world.port.releaseAll('pedido-liberar-1', [ref], at(60));

    expect(await world.releasesOf(ref.reservationId)).toBe(1);
  });

  it('no libera una reserva que ya no está viva', async () => {
    const world = await make();
    const row = snap(randomUUID(), 1, 'RELEASED');
    await world.seed('pedido-liberar-2', [row]);

    await world.port.releaseAll('pedido-liberar-2', [await world.refOf(row.reservationId)], NOW);

    expect(await world.releasesOf(row.reservationId)).toBe(0);
  });
}

// Contrato del puerto OrderReservationsPort: lo cumplen el fake y el adaptador sobre inventario.
export function orderReservationsContract(label: string, make: Factory): void {
  describe(`OrderReservationsPort (${label})`, () => {
    listCases(make);
    listOtherCases(make);
    freezeOkCases(make);
    freezeEmptyCases(make);
    freezeFrozenCases(make);
    freezeNoneCases(make);
    freezeClosedCases(make);
    blockCases(make);
    releaseCases(make);
    collectionCases(make);
  });
}
