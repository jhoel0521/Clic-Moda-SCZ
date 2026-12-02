import { FakeClock } from '../../../shared/testing/fake-clock.js';
import { ReservationCommand } from '../../domain/entities/reservation-command.entity.js';
import { StockLevel } from '../../domain/entities/stock-level.entity.js';
import { StockReservation } from '../../domain/entities/stock-reservation.entity.js';
import type { ReservationCommandsRepository } from '../../domain/reservation-commands.repository.port.js';
import { ReservationPolicy } from '../../domain/reservation-policy.js';
import { StockPolicy } from '../../domain/stock-policy.js';
import { ReservationId, VariantId } from '../../domain/value-objects/ids.vo.js';
import { HolderRef } from '../../domain/value-objects/reservation-values.js';
import { ReorderLevel } from '../../domain/value-objects/stock-values.vo.js';
import { InMemoryReservationCommands } from '../../testing/in-memory-reservation-commands.repository.js';
import { InMemoryStockProcessing } from '../../testing/in-memory-stock-processing.js';
import { InMemoryStockReservations } from '../../testing/in-memory-stock-reservations.js';
import { InMemoryStockStore } from '../../testing/in-memory-stock-store.js';
import { alwaysThrows, decidesNotDue } from '../../testing/test-deciders.js';
import { ThrowingReservationCommands } from '../../testing/throwing-reservation-commands.js';
import type { ProcessingDeciders } from '../ports/inventory.ports.js';
import { SweepDueReservationsUseCase } from './sweep-due-reservations.use-case.js';

const TTL = 60;
const real: ProcessingDeciders = {
  stock: (command, level) => StockPolicy.decide(command, level),
  reservation: (command, state, now, settings) =>
    ReservationPolicy.decide(command, state, now, settings),
};

function setup(clock = new FakeClock()) {
  const store = new InMemoryStockStore();
  const reservations = new InMemoryStockReservations(store);
  const commands = new InMemoryReservationCommands(store);
  const sweepWith = (repo: ReservationCommandsRepository = commands) =>
    new SweepDueReservationsUseCase(reservations, repo, clock);
  const processing = new InMemoryStockProcessing(store);
  return { store, clock, reservations, commands, processing, sweep: sweepWith(), sweepWith };
}
type World = ReturnType<typeof setup>;

let holders = 0;
function seed(world: World, variantId = VariantId.generate()): StockReservation {
  holders += 1;
  const input = {
    ...{ id: ReservationId.generate(), holderRef: HolderRef.of(`pedido-${holders}`) },
    ...{ lineNo: 1, variantId, units: 1 },
  };
  const row = StockReservation.activate(input, world.clock.now(), TTL);
  world.store.reservations.set(row.id.value, row);
  return row;
}

// Una variante con un par físico y reservado, para que el vencimiento tenga qué devolver.
function stockedRow(world: World): StockReservation {
  const variantId = VariantId.generate();
  const level = { variantId, onHand: 1, reserved: 1, location: null };
  world.store.levels.set(
    variantId.value,
    StockLevel.restore({ ...level, reorderLevel: ReorderLevel.of(0) })
  );
  return seed(world, variantId);
}

const pastDue = (world: World): void => world.clock.advance((TTL + 1) * 1000);
const seedMany = (world: World, count: number): StockReservation[] =>
  Array.from({ length: count }, () => seed(world));

const expireKeys = (world: World): string[] =>
  [...world.store.reservationCommands.values()]
    .filter((command) => command.type === 'EXPIRE')
    .sort((a, b) => a.seq! - b.seq!)
    .map((command) => command.idempotencyKey.value);

// Procesa el EXPIRE pendiente hasta que se agota con un decisor que siempre falla.
async function exhaustPending(world: World): Promise<void> {
  for (let attempt = 0; attempt < 5; attempt++) {
    world.clock.advance(10_000);
    await world.processing.processNext(alwaysThrows, world.clock.now());
  }
}

// Una generación que falla: el barrido la encola y la cola la agota. Devuelve su hora de resolución.
async function failGeneration(world: World): Promise<Date> {
  expect((await world.sweep.execute()).created).toBe(1);
  await exhaustPending(world);
  return world.clock.now();
}

function sweepCases(): void {
  it('repetir la pasada no repite el EXPIRE', async () => {
    const world = setup();
    seed(world);
    pastDue(world);

    expect((await world.sweep.execute()).created).toBe(1);
    expect((await world.sweep.execute()).created).toBe(0);
    expect(expireKeys(world)).toHaveLength(1);
  });

  it('250 vencidas: tres pasadas dan 100, 100 y 50, sin repetir ninguna', async () => {
    const world = setup();
    seedMany(world, 250);
    pastDue(world);

    const created = [];
    for (let pass = 0; pass < 3; pass++) created.push((await world.sweep.execute()).created);
    expect(created).toEqual([100, 100, 50]);
    expect(new Set(expireKeys(world)).size).toBe(250);
  });
}

function batchCases(): void {
  it('las claves existentes y los encolados fallidos no llenan el lote', async () => {
    const world = setup();
    const rows = seedMany(world, 100);
    pastDue(world);
    for (const row of rows.slice(0, 2)) await existingExpire(world, row);
    const throwing = new ThrowingReservationCommands(world.commands, new Set([rows[2]!.id.value]));
    const result = await world.sweepWith(throwing).execute();

    expect(result.created).toBe(97);
    expect(result.failed.map((failure) => failure.reservationId)).toEqual([rows[2]!.id.value]);
  });
}

// El EXPIRE de la generación 0 de esa reserva ya existe, resuelto, con la misma clave.
async function existingExpire(world: World, row: StockReservation): Promise<void> {
  const target = { reservationId: row.id, variantId: row.variantId, units: row.units };
  const command = ReservationCommand.expire(
    { ...target, dueAt: row.expiresAt!, generation: 0 },
    world.clock.now()
  );
  command.reject('NOT_APPLICABLE', world.clock.now());
  await world.commands.enqueueAll([command]);
}

function waitCases(): void {
  it('un encolado fallido espera un minuto y la nueva entra en la pasada siguiente', async () => {
    const world = setup();
    const failing = seedMany(world, 100);
    world.clock.advance(5_000);
    seed(world);
    world.clock.advance(56_000);
    const ids = new Set(failing.map((row) => row.id.value));
    const sweep = world.sweepWith(new ThrowingReservationCommands(world.commands, ids));
    expect((await sweep.execute()).failed).toHaveLength(100);
    world.clock.advance(5_000);

    expect(await sweep.execute()).toEqual({ created: 1, failed: [] });
    world.clock.advance(54_000);
    expect(await sweep.execute()).toEqual({ created: 0, failed: [] });
    world.clock.advance(1_000);
    expect((await sweep.execute()).failed).toHaveLength(100);
  });
}

function deferredCases(): void {
  it('las que esperan tras un fallo no tapan a una vencida nueva', async () => {
    const world = setup();
    const later = new Date(world.clock.now().getTime() + 3_600_000);
    for (const row of seedMany(world, 100))
      await world.reservations.deferExpiry(row.id.value, later);
    seed(world);
    pastDue(world);

    expect(await world.sweep.execute()).toEqual({ created: 1, failed: [] });
  });
}

// Mueve el reloj a `ms` después de `resolved` y corre una pasada: devuelve los comandos que creó.
async function sweepAfter(world: World, resolved: Date, ms: number): Promise<number> {
  world.clock.advance(resolved.getTime() + ms - world.clock.now().getTime());
  return (await world.sweep.execute()).created;
}

function notDueCases(): void {
  it('un NOT_DUE se encola de nuevo cada 60 s, con la generación en la clave', async () => {
    const world = setup();
    const row = seed(world);
    pastDue(world);
    for (let generation = 0; generation < 4; generation++) {
      expect((await world.sweep.execute()).created).toBe(1);
      await world.processing.processNext(decidesNotDue, world.clock.now());
      expect(await sweepAfter(world, world.clock.now(), 59_000)).toBe(0);
      world.clock.advance(1_000);
    }
    const suffixes = expireKeys(world).map((key) => key.split(':').slice(3).join(':'));
    expect(suffixes).toEqual(['', '1', '2', '3']);
    expect(world.store.reservations.get(row.id.value)?.status).toBe('ACTIVE');
  });
}

function failedGenerationCases(): void {
  it('una generación fallida se reintenta cada 60 s hasta que se aplica', async () => {
    const world = setup();
    const row = stockedRow(world);
    pastDue(world);
    for (let generation = 0; generation < 3; generation++) {
      const resolved = await failGeneration(world);
      expect(await sweepAfter(world, resolved, 59_000)).toBe(0);
      world.clock.advance(1_000);
    }
    expect(await world.reservations.overdueCount(world.clock.now())).toBe(1);
    expect(expireKeys(world).map((key) => key.split(':').length)).toEqual([3, 4, 4]);
    expect(world.store.published).toEqual([]);

    expect((await world.sweep.execute()).created).toBe(1);
    await world.processing.processNext(real, world.clock.now());
    expect(world.store.reservations.get(row.id.value)?.status).toBe('EXPIRED');
  });
}

function exactWaitCases(): void {
  it('la espera de un minuto es exacta tras la generación 4', async () => {
    const world = setup();
    seed(world);
    pastDue(world);
    let resolved = await failGeneration(world);
    for (let generation = 1; generation < 5; generation++) {
      world.clock.advance(60_000);
      resolved = await failGeneration(world);
    }

    expect(await sweepAfter(world, resolved, 59_000)).toBe(0);
    expect(await sweepAfter(world, resolved, 60_000)).toBe(1);
    expect(expireKeys(world).at(-1)?.endsWith(':5')).toBe(true);
  });
}

function frozenCases(): void {
  it('una reserva congelada llega al fin de su plazo y queda EXPIRED', async () => {
    const world = setup();
    const row = stockedRow(world);
    const holder = row.holderRef!.value;
    expect(await world.reservations.freezeAll(holder, [row.id.value], world.clock.now(), 900)).toBe(
      true
    );
    world.clock.advance(15 * 60_000);

    expect((await world.sweep.execute()).created).toBe(1);
    await world.processing.processNext(real, world.clock.now());
    expect(world.store.reservations.get(row.id.value)?.status).toBe('EXPIRED');
    expect(world.store.levels.get(row.variantId.value)?.reserved).toBe(0);
  });
}

function freezeRaceCases(): void {
  it('un EXPIRE tras congelar queda NOT_DUE y el barrido encola otro del nuevo vencimiento', async () => {
    const sweepClock = new FakeClock();
    const world = setup(sweepClock);
    const row = stockedRow(world);
    const holder = row.holderRef!.value;
    sweepClock.advance(TTL * 1000);
    const confirmClock = new FakeClock(new Date(sweepClock.now().getTime() - 1000));
    expect((await world.sweep.execute()).created).toBe(1);
    await world.reservations.freezeAll(holder, [row.id.value], confirmClock.now(), 900);
    const first = await world.processing.processNext(real, world.clock.now());
    expect([first?.command.status, first?.command.rejectReason]).toEqual(['REJECTED', 'NOT_DUE']);

    world.clock.advance(900_000);
    expect((await world.sweep.execute()).created).toBe(1);
    await world.processing.processNext(real, world.clock.now());
    expect(world.store.reservations.get(row.id.value)?.status).toBe('EXPIRED');
    expect(new Set(expireKeys(world)).size).toBe(2);
  });
}

describe('SweepDueReservationsUseCase: pasadas', sweepCases);
describe('SweepDueReservationsUseCase: lote', batchCases);
describe('SweepDueReservationsUseCase: esperas tras un fallo', waitCases);
describe('SweepDueReservationsUseCase: generación tras NOT_DUE', notDueCases);
describe('SweepDueReservationsUseCase: generación tras un fallo', failedGenerationCases);
describe('SweepDueReservationsUseCase: reservas congeladas', frozenCases);
describe('SweepDueReservationsUseCase: reservas que esperan', deferredCases);
describe('SweepDueReservationsUseCase: espera exacta', exactWaitCases);
describe('SweepDueReservationsUseCase: congelamiento en carrera', freezeRaceCases);
