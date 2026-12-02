import { FakeClock } from '../../../shared/testing/fake-clock.js';
import { StockReservation } from '../../domain/entities/stock-reservation.entity.js';
import { ReservationId, VariantId } from '../../domain/value-objects/ids.vo.js';
import { HolderRef } from '../../domain/value-objects/reservation-values.js';
import { InMemoryStockReservations } from '../../testing/in-memory-stock-reservations.js';
import { InMemoryStockStore } from '../../testing/in-memory-stock-store.js';
import { FreezeHolderReservationsUseCase } from './freeze-holder-reservations.use-case.js';
import { ListHolderReservationsUseCase } from './list-holder-reservations.use-case.js';

const HOLDER = 'pedido-1';

function setup() {
  const store = new InMemoryStockStore();
  const clock = new FakeClock();
  const reservations = new InMemoryStockReservations(store);
  const settings = { ttlSeconds: 1800, confirmHoldSeconds: 900 };
  return {
    store,
    clock,
    freeze: new FreezeHolderReservationsUseCase(reservations, settings),
    list: new ListHolderReservationsUseCase(reservations),
  };
}
type World = ReturnType<typeof setup>;

function seed(world: World, lineNo: number, ttlSeconds = 1800): StockReservation {
  const input = {
    ...{ id: ReservationId.generate(), holderRef: HolderRef.of(HOLDER), lineNo },
    ...{ variantId: VariantId.generate(), units: 1 },
  };
  const row = StockReservation.activate(input, world.clock.now(), ttlSeconds);
  world.store.reservations.set(row.id.value, row);
  return row;
}

function freezeCases(): void {
  it('congela con el plazo de RESERVATION_SETTINGS', async () => {
    const world = setup();
    const row = seed(world, 1);
    const now = world.clock.now();
    const frozen = await world.freeze.execute({
      holderRef: HOLDER,
      reservationIds: [row.id.value],
      now,
    });

    expect(frozen).toBe(true);
    const saved = world.store.reservations.get(row.id.value);
    expect([saved?.status, saved?.frozenUntil]).toEqual([
      'FROZEN',
      new Date(now.getTime() + 15 * 60_000),
    ]);
  });
}

function overdueCases(): void {
  it('devuelve false si una ya venció y no congela ninguna', async () => {
    const world = setup();
    const ids = [seed(world, 1).id.value, seed(world, 2, 60).id.value];
    world.clock.advance(60_000);
    const frozen = await world.freeze.execute({
      ...{ holderRef: HOLDER, reservationIds: ids, now: world.clock.now() },
    });

    expect(frozen).toBe(false);
    const states = ids.map((id) => world.store.reservations.get(id)?.status);
    expect(states).toEqual(['ACTIVE', 'ACTIVE']);
  });
}

function listCases(): void {
  it('la lectura por titular trae línea, estado, motivo de rechazo, vencimientos y venta fallida', async () => {
    const world = setup();
    const first = seed(world, 1);
    const second = seed(world, 2);
    const failed = StockReservation.restore({ ...second.snapshot, saleFailed: true });
    world.store.reservations.set(second.id.value, failed);

    expect(await world.list.execute(HOLDER)).toEqual([
      {
        ...{ reservationId: first.id.value, lineNo: 1, status: 'ACTIVE', rejectReason: null },
        ...{ expiresAt: first.expiresAt, frozenUntil: null, saleFailed: false },
      },
      {
        ...{ reservationId: second.id.value, lineNo: 2, status: 'ACTIVE', rejectReason: null },
        ...{ expiresAt: second.expiresAt, frozenUntil: null, saleFailed: true },
      },
    ]);
    expect(await world.list.execute('otro')).toEqual([]);
  });
}

describe('FreezeHolderReservationsUseCase', freezeCases);
describe('FreezeHolderReservationsUseCase: una vencida', overdueCases);
describe('ListHolderReservationsUseCase', listCases);
