import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SweepDueReservationsUseCase } from '../../application/use-cases/sweep-due-reservations.use-case.js';
import { StockReservation } from '../../domain/entities/stock-reservation.entity.js';
import { ReservationId, VariantId } from '../../domain/value-objects/ids.vo.js';
import { HolderRef } from '../../domain/value-objects/reservation-values.js';
import { FakeClock } from '../../../shared/testing/fake-clock.js';
import { FakeSleep } from '../../../shared/testing/fake-sleep.js';
import type { Env } from '../../../shared/infrastructure/config/env.schema.js';
import { InMemoryReservationCommands } from '../../testing/in-memory-reservation-commands.repository.js';
import { InMemoryStockReservations } from '../../testing/in-memory-stock-reservations.js';
import { InMemoryStockStore } from '../../testing/in-memory-stock-store.js';
import { ThrowingReservationCommands } from '../../testing/throwing-reservation-commands.js';
import { ReservationSweeper } from './reservation-sweeper.js';

afterEach(() => vi.restoreAllMocks());

const RESERVATION_SWEEP_MS = 15_000;
const TTL = 60;

function setup(failing: Set<string> = new Set()) {
  const store = new InMemoryStockStore();
  const clock = new FakeClock();
  const sleeper = new FakeSleep(clock);
  const reservations = new InMemoryStockReservations(store);
  const commands = new ThrowingReservationCommands(new InMemoryReservationCommands(store), failing);
  const useCase = new SweepDueReservationsUseCase(reservations, commands, clock);
  return { store, clock, sleeper, reservations, useCase, sweeper: sweeperOf(useCase, sleeper) };
}
type World = ReturnType<typeof setup>;

function sweeperOf(useCase: SweepDueReservationsUseCase, sleeper: FakeSleep, mode = 'on') {
  const values = { RESERVATION_SWEEPER: mode, RESERVATION_SWEEP_MS };
  const config = new ConfigService<Env, true>(values as unknown as Env);
  return new ReservationSweeper(useCase, config, sleeper.sleep);
}

let holders = 0;
function seed(world: World): StockReservation {
  holders += 1;
  const input = {
    ...{ id: ReservationId.generate(), holderRef: HolderRef.of(`pedido-${holders}`) },
    ...{ lineNo: 1, variantId: VariantId.generate(), units: 1 },
  };
  const row = StockReservation.activate(input, world.clock.now(), TTL);
  world.store.reservations.set(row.id.value, row);
  return row;
}

const pastDue = (world: World): void => world.clock.advance((TTL + 1) * 1000);
const seedMany = (world: World, count: number): StockReservation[] =>
  Array.from({ length: count }, () => seed(world));
const expireCount = (world: World): number => world.store.reservationCommands.size;

function manyCases(): void {
  it('250 vencidas: sin pausa tras la primera y la segunda pasada, y una tras la tercera', async () => {
    const world = setup();
    seedMany(world, 250);
    pastDue(world);

    await world.sweeper.runPass();
    await world.sweeper.runPass();
    expect(world.sleeper.pauses).toEqual([]);
    await world.sweeper.runPass();
    expect(world.sleeper.pauses).toEqual([RESERVATION_SWEEP_MS]);
    expect(expireCount(world)).toBe(250);
  });
}

function pauseCases(): void {
  it('las que esperan tras un fallo no tapan a la nueva y la pasada pide la pausa', async () => {
    const world = setup();
    const later = new Date(world.clock.now().getTime() + 3_600_000);
    for (const row of seedMany(world, 100))
      await world.reservations.deferExpiry(row.id.value, later);
    seed(world);
    pastDue(world);
    await world.sweeper.runPass();

    expect(expireCount(world)).toBe(1);
    expect(world.sleeper.pauses).toEqual([RESERVATION_SWEEP_MS]);
  });

  it('con 100 vencidas y un encolado que falla, la pasada crea menos de 100 y pide la pausa', async () => {
    const failing = new Set<string>();
    const world = setup(failing);
    const rows = seedMany(world, 100);
    failing.add(rows[0]!.id.value);
    pastDue(world);
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    await world.sweeper.runPass();

    expect(expireCount(world)).toBe(99);
    expect(world.sleeper.pauses).toEqual([RESERVATION_SWEEP_MS]);
  });
}

function errorCases(): void {
  it('un error de encolado no detiene la pasada y se registra con la reserva', async () => {
    const failing = new Set<string>();
    const world = setup(failing);
    const rows = [
      seed(world),
      (world.clock.advance(1000), seed(world)),
      (world.clock.advance(1000), seed(world)),
    ];
    failing.add(rows[1]!.id.value);
    pastDue(world);
    const spy = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    await world.sweeper.runPass();

    const queued = [...world.store.reservationCommands.values()].map((c) => c.reservationId.value);
    expect(queued).toEqual([rows[0]!.id.value, rows[2]!.id.value]);
    expect(String(spy.mock.calls[0]?.[0])).toContain(rows[1]!.id.value);
  });
}

function brokenCases(): void {
  it('si el caso de uso lanza, la pasada lo registra y pide la pausa', async () => {
    const world = setup();
    const broken = { execute: () => Promise.reject(new Error('base caída')) };
    const sweeper = sweeperOf(broken as unknown as SweepDueReservationsUseCase, world.sleeper);
    const spy = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    await sweeper.runPass();

    expect(String(spy.mock.calls[0]?.[0])).toContain('base caída');
    expect(world.sleeper.pauses).toEqual([RESERVATION_SWEEP_MS]);
  });
}

function offCases(): void {
  it('con off, onApplicationBootstrap no llama al caso de uso', () => {
    const world = setup();
    const execute = vi.spyOn(world.useCase, 'execute');
    sweeperOf(world.useCase, world.sleeper, 'off').onApplicationBootstrap();

    expect(execute).not.toHaveBeenCalled();
  });
}

describe('ReservationSweeper: lotes llenos', manyCases);
describe('ReservationSweeper: pausas', pauseCases);
describe('ReservationSweeper: errores', errorCases);
describe('ReservationSweeper: caso de uso roto', brokenCases);
describe('ReservationSweeper: apagado', offCases);
