import { FakeClock } from '../../../shared/testing/fake-clock.js';
import { StockReservation } from '../../domain/entities/stock-reservation.entity.js';
import { ReservationId, VariantId } from '../../domain/value-objects/ids.vo.js';
import { HolderRef } from '../../domain/value-objects/reservation-values.js';
import { InMemoryReservationCommands } from '../../testing/in-memory-reservation-commands.repository.js';
import { InMemoryStockReservations } from '../../testing/in-memory-stock-reservations.js';
import { InMemoryStockStore } from '../../testing/in-memory-stock-store.js';
import { BlockHolderSalesUseCase } from './block-holder-sales.use-case.js';
import { ReleaseHolderReservationsUseCase } from './release-holder-reservations.use-case.js';

const HOLDER = 'pedido-1';

function setup() {
  const store = new InMemoryStockStore();
  const reservations = new InMemoryStockReservations(store);
  const commands = new InMemoryReservationCommands(store);
  return {
    store,
    clock: new FakeClock(),
    block: new BlockHolderSalesUseCase(reservations, commands),
    release: new ReleaseHolderReservationsUseCase(reservations, commands),
  };
}
type World = ReturnType<typeof setup>;

function seed(world: World, holder: string, status: 'ACTIVE' | 'FROZEN' | 'SOLD') {
  const input = {
    ...{ id: ReservationId.generate(), holderRef: HolderRef.of(holder), lineNo: 1 },
    ...{ variantId: VariantId.generate(), units: 1 },
  };
  const row = StockReservation.activate(input, world.clock.now(), 1800);
  if (status === 'FROZEN') row.freeze(world.clock.now());
  if (status === 'SOLD') row.close('SOLD', world.clock.now());
  world.store.reservations.set(row.id.value, row);
  return { reservationId: row.id.value, variantId: row.variantId.value, units: 1 };
}

const keys = (world: World): string[] =>
  [...world.store.reservationCommands.values()].map((command) => command.idempotencyKey.value);

function blockCases(): void {
  it('bloquea el SELL de una reserva FROZEN del titular', async () => {
    const world = setup();
    const ref = seed(world, HOLDER, 'FROZEN');
    const now = world.clock.now();

    expect(await world.block.execute({ holderRef: HOLDER, refs: [ref], now })).toBe(true);
    const [command] = [...world.store.reservationCommands.values()];
    expect([command?.idempotencyKey.value, command?.status, command?.rejectReason]).toEqual([
      `SELL:${ref.reservationId}`,
      'REJECTED',
      'NOT_APPLICABLE',
    ]);
  });

  it('una referencia de otro titular o de una reserva SOLD no crea ningún comando', async () => {
    const world = setup();
    const other = seed(world, 'otro', 'FROZEN');
    const sold = seed(world, HOLDER, 'SOLD');
    const now = world.clock.now();

    expect(await world.block.execute({ holderRef: HOLDER, refs: [other, sold], now })).toBe(true);
    expect(keys(world)).toEqual([]);
  });
}

function releaseCasesA(): void {
  it('pide el RELEASE de las vivas del titular una sola vez', async () => {
    const world = setup();
    const [active, frozen] = [seed(world, HOLDER, 'ACTIVE'), seed(world, HOLDER, 'FROZEN')];
    const input = { holderRef: HOLDER, refs: [active, frozen], now: world.clock.now() };

    expect(await world.release.execute(input)).toBe(2);
    expect(await world.release.execute(input)).toBe(0);
    expect(keys(world).sort()).toEqual(
      [`RELEASE:${active.reservationId}`, `RELEASE:${frozen.reservationId}`].sort()
    );
  });
}

function releaseCasesB(): void {
  it('una referencia de otro titular o de una reserva SOLD no crea ningún comando', async () => {
    const world = setup();
    const other = seed(world, 'otro', 'ACTIVE');
    const sold = seed(world, HOLDER, 'SOLD');
    const now = world.clock.now();

    expect(await world.release.execute({ holderRef: HOLDER, refs: [other, sold], now })).toBe(0);
    expect(keys(world)).toEqual([]);
  });
}

function releaseCasesC(): void {
  it('reabre el RELEASE agotado en vez de crear otro', async () => {
    const world = setup();
    const ref = seed(world, HOLDER, 'FROZEN');
    const input = { holderRef: HOLDER, refs: [ref], now: world.clock.now() };
    await world.release.execute(input);
    const [command] = [...world.store.reservationCommands.values()];
    command?.reject('PROCESSING_FAILED', world.clock.now());

    expect(await world.release.execute(input)).toBe(1);
    expect([...world.store.reservationCommands.values()].map((c) => c.status)).toEqual(['PENDING']);
  });
}

function releaseCases(): void {
  releaseCasesA();
  releaseCasesB();
  releaseCasesC();
}

describe('BlockHolderSalesUseCase', blockCases);
describe('ReleaseHolderReservationsUseCase', releaseCases);
