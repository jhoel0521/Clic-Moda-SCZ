import type {
  ProcessingDeciders,
  StockCommandProcessingPort,
} from '../application/ports/inventory.ports.js';
import { ReservationCommand } from '../domain/entities/reservation-command.entity.js';
import { StockCommand } from '../domain/entities/stock-command.entity.js';
import type { StockMovement } from '../domain/entities/stock-movement.entity.js';
import { StockReservation } from '../domain/entities/stock-reservation.entity.js';
import type { ReservationCommandsRepository } from '../domain/reservation-commands.repository.port.js';
import type { StockCommandsRepository } from '../domain/stock-commands.repository.port.js';
import type { StockLevelsRepository } from '../domain/stock-levels.repository.port.js';
import { ReservationPolicy } from '../domain/reservation-policy.js';
import { StockPolicy } from '../domain/stock-policy.js';
import { retryPolicyOf, type CommandType } from '../domain/value-objects/command-values.js';
import { CommandId, ReservationId, type VariantId } from '../domain/value-objects/ids.vo.js';
import { HolderRef, type ReservationStatus } from '../domain/value-objects/reservation-values.js';
import {
  IdempotencyKey,
  Operator,
  Quantity,
  Reason,
} from '../domain/value-objects/stock-values.vo.js';
import { alwaysThrows, throwsFor } from './test-deciders.js';

export interface ProcessingWorld {
  commands: StockCommandsRepository;
  levels: StockLevelsRepository;
  processing: StockCommandProcessingPort;
  newVariant(): Promise<VariantId>;
  movementsOf(variantId: VariantId): Promise<StockMovement[]>;
  // Los eventos que el procesamiento guardó para esa variante, en orden.
  eventsOf(variantId: VariantId): Promise<{ type: string; payload: Record<string, unknown> }[]>;
}
type Factory = () => Promise<ProcessingWorld> | ProcessingWorld;

const T0 = new Date('2026-11-10T10:00:00Z');
const later = (ms: number): Date => new Date(T0.getTime() + ms);

const stockCommand = (variantId: VariantId, type: CommandType, units: number): StockCommand =>
  StockCommand.accept(
    {
      variantId,
      type,
      quantity: type === 'ADJUST' ? Quantity.count(units) : Quantity.positive(units),
      reason: Reason.of('Prueba de contrato'),
      operator: Operator.of('u-1'),
      idempotencyKey: null,
    },
    T0
  );

async function enqueue(
  world: ProcessingWorld,
  variantId: VariantId,
  type: CommandType,
  units: number
) {
  return (await world.commands.enqueue(stockCommand(variantId, type, units))).command;
}

const decide: ProcessingDeciders = {
  stock: StockPolicy.decide,
  reservation: ReservationPolicy.decide,
};

// Procesa hasta vaciar la cola (con el reloj fijo); devuelve los resultados en orden.
async function drain(world: ProcessingWorld, now: Date = T0) {
  const results = [];
  for (;;) {
    const next = await world.processing.processNext(decide, now);
    if (!next) return results;
    results.push(next);
  }
}

function basicCases(make: Factory): void {
  it('devuelve null si no hay comandos', async () => {
    const world = await make();

    expect(await world.processing.processNext(decide, T0)).toBeNull();
  });

  it('un ingreso queda APPLIED con su movimiento y el stock sube', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    const received = await enqueue(world, variantId, 'RECEIVE', 12);
    const result = await world.processing.processNext(decide, T0);

    expect(result?.outcome).toBe('APPLIED');
    const delta = result?.kind === 'MOVEMENT' ? result.movement?.delta : undefined;
    expect([result?.command.status, delta]).toEqual(['APPLIED', 12]);
    expect((await world.commands.findById(received.id))?.movementId).not.toBeNull();
    expect((await world.levels.findByVariantId(variantId))?.onHand).toBe(12);
  });

  it('un comando resuelto no se procesa dos veces', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    await enqueue(world, variantId, 'RECEIVE', 5);
    await drain(world);

    expect(await world.processing.processNext(decide, T0)).toBeNull();
    expect(await world.movementsOf(variantId)).toHaveLength(1);
  });
}

function kindCases(make: Factory): void {
  it('un ingreso devuelve kind MOVEMENT', async () => {
    const world = await make();
    await enqueue(world, await world.newVariant(), 'RECEIVE', 3);

    expect((await world.processing.processNext(decide, T0))?.kind).toBe('MOVEMENT');
  });
}

function orderCases(make: Factory): void {
  it('procesa en orden de llegada dentro de una variante', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    const first = await enqueue(world, variantId, 'RECEIVE', 5);
    const second = await enqueue(world, variantId, 'WITHDRAW', 3);
    const order = (await drain(world)).map((result) => result.command.id.value);

    expect(order).toEqual([first.id.value, second.id.value]);
    expect((await world.levels.findByVariantId(variantId))?.onHand).toBe(2);
  });

  it('una salida mayor al disponible queda REJECTED sin tocar el stock ni crear movimiento', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    await enqueue(world, variantId, 'WITHDRAW', 5);
    const [result] = await drain(world);

    expect([result?.outcome, result?.command.rejectReason]).toEqual([
      'REJECTED',
      'INSUFFICIENT_STOCK',
    ]);
    expect(await world.movementsOf(variantId)).toHaveLength(0);
  });
}

function orderCases2(make: Factory): void {
  it('un ajuste por conteo calcula el cambio al procesar', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    for (const [type, units] of [
      ['RECEIVE', 10],
      ['ADJUST', 8],
    ] as const) {
      await enqueue(world, variantId, type, units);
    }
    await drain(world);

    expect((await world.movementsOf(variantId)).map((m) => m.delta).sort()).toEqual([-2, 10]);
    expect((await world.levels.findByVariantId(variantId))?.onHand).toBe(8);
  });
}

function firstComeCases(make: Factory): void {
  it('gana el primero: con 3 unidades y 10 salidas de 1, se aplican las 3 primeras y 7 se rechazan', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    await enqueue(world, variantId, 'RECEIVE', 3);
    const withdrawals = [];
    for (let i = 0; i < 10; i++) withdrawals.push(await enqueue(world, variantId, 'WITHDRAW', 1));
    await drain(world);

    const finals = await Promise.all(withdrawals.map((c) => world.commands.findById(c.id)));
    expect(finals.map((c) => c?.status)).toEqual([
      ...Array(3).fill('APPLIED'),
      ...Array(7).fill('REJECTED'),
    ]);
    expect((await world.levels.findByVariantId(variantId))?.onHand).toBe(0);
  });
}

function firstComeCases2(make: Factory): void {
  it('el stock siempre coincide con la suma de los movimientos', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    for (const [type, units] of [
      ['RECEIVE', 20],
      ['WITHDRAW', 7],
      ['ADJUST', 9],
      ['WITHDRAW', 50],
    ] as const) {
      await enqueue(world, variantId, type, units);
    }
    await drain(world);

    const sum = (await world.movementsOf(variantId)).reduce((total, m) => total + m.delta, 0);
    expect((await world.levels.findByVariantId(variantId))?.onHand).toBe(sum);
  });
}

function retryCases(make: Factory): void {
  it('un fallo no cambia nada: el comando sigue PENDING con un intento contado', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    const received = await enqueue(world, variantId, 'RECEIVE', 5);
    const result = await world.processing.processNext(alwaysThrows, T0);
    const after = await world.commands.findById(received.id);

    expect(result?.outcome).toBe('RETRY');
    expect([after?.status, after?.attempts]).toEqual(['PENDING', 1]);
    expect((await world.levels.findByVariantId(variantId))?.onHand ?? 0).toBe(0);
    expect(await world.movementsOf(variantId)).toHaveLength(0);
  });
}

function retryCases2(make: Factory): void {
  it('un comando en espera de reintento bloquea a los posteriores de su variante, no a las otras', async () => {
    const world = await make();
    const [blocked, other] = [await world.newVariant(), await world.newVariant()];
    const first = await enqueue(world, blocked, 'RECEIVE', 5);
    await enqueue(world, blocked, 'RECEIVE', 7);
    const unrelated = await enqueue(world, other, 'RECEIVE', 1);
    await world.processing.processNext(alwaysThrows, T0);

    const processed = (await drain(world, T0)).map((result) => result.command.id.value);
    expect(processed).toEqual([unrelated.id.value]);
    expect((await world.commands.findById(first.id))?.status).toBe('PENDING');
  });

  it('pasada la espera, el comando se reintenta y luego sigue el siguiente', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    const first = await enqueue(world, variantId, 'RECEIVE', 5);
    const second = await enqueue(world, variantId, 'RECEIVE', 7);
    await world.processing.processNext(alwaysThrows, T0);

    const order = (await drain(world, later(60_000))).map((result) => result.command.id.value);
    expect(order).toEqual([first.id.value, second.id.value]);
  });
}

function retryCases3(make: Factory): void {
  it('agotados los 5 intentos queda REJECTED con PROCESSING_FAILED y la cola avanza', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    const poison = await enqueue(world, variantId, 'RECEIVE', 5);
    const next = await enqueue(world, variantId, 'RECEIVE', 7);
    for (let attempt = 1; attempt <= 5; attempt++) {
      await world.processing.processNext(alwaysThrows, later(attempt * 3_600_000));
    }

    const failed = await world.commands.findById(poison.id);
    expect([failed?.status, failed?.rejectReason, failed?.attempts]).toEqual([
      'REJECTED',
      'PROCESSING_FAILED',
      5,
    ]);
    await drain(world, later(10 * 3_600_000));
    expect((await world.commands.findById(next.id))?.status).toBe('APPLIED');
  });
}

function eventCases(make: Factory): void {
  it('aplicar un comando guarda un evento con el estado resultante; rechazarlo no guarda ninguno', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    await enqueue(world, variantId, 'RECEIVE', 12);
    await enqueue(world, variantId, 'WITHDRAW', 5);
    await enqueue(world, variantId, 'WITHDRAW', 99);

    await drain(world);
    const events = await world.eventsOf(variantId);

    expect(events.map((e) => e.type)).toEqual(['stock.applied', 'stock.applied']);
    expect(
      events.map((e) => [e.payload.delta, e.payload.onHandAfter, e.payload.availableAfter])
    ).toEqual([
      [12, 12, 12],
      [-5, 7, 7],
    ]);
  });
}

// Secuencia pseudoaleatoria fija (siempre la misma): ingresos, salidas y ajustes mezclados en varias variantes.
function mixedCommands(count: number): { variant: number; type: CommandType; units: number }[] {
  let seed = 12345;
  const next = (limit: number): number => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed % limit;
  };
  const kinds: CommandType[] = ['RECEIVE', 'WITHDRAW', 'ADJUST'];
  return Array.from({ length: count }, () => ({
    variant: next(3),
    type: kinds[next(3)] as CommandType,
    units: 1 + next(8),
  }));
}

function balanceCases(make: Factory): void {
  it('cada movimiento guarda el saldo que quedó, y el último es igual al stock de la variante', async () => {
    const world = await make();
    const variants = [await world.newVariant(), await world.newVariant(), await world.newVariant()];
    for (const { variant, type, units } of mixedCommands(60)) {
      await enqueue(world, variants[variant] as VariantId, type, units);
    }
    const running = new Map<string, number>();

    for (const result of await drain(world)) {
      if (result.kind !== 'MOVEMENT' || !result.movement) continue;
      const key = result.movement.variantId.value;
      const balance = (running.get(key) ?? 0) + result.movement.delta;
      running.set(key, balance);
      expect(result.movement.balanceAfter).toBe(balance);
    }

    expect(running.size).toBeGreaterThan(0);
    for (const variantId of variants) {
      const level = await world.levels.findByVariantId(variantId);
      expect(running.get(variantId.value) ?? 0).toBe(level?.onHand ?? 0);
    }
  });
}

// Suite de contrato: toda implementación del puerto (fake en memoria y TypeORM) debe pasarla.
export function stockCommandProcessingContract(label: string, make: Factory): void {
  describe(`StockCommandProcessingPort: ${label}`, () => {
    basicCases(make);
    kindCases(make);
    orderCases(make);
    orderCases2(make);
    firstComeCases(make);
    firstComeCases2(make);
    retryCases(make);
    retryCases2(make);
    retryCases3(make);
    balanceCases(make);
    eventCases(make);
  });
}

// --- Comandos de reserva (D2): el mismo carril, decididos por `ReservationPolicy` ---

type Events = { type: string; payload: Record<string, unknown> }[];

export interface ReservationProcessingWorld extends ProcessingWorld {
  reservationCommands: ReservationCommandsRepository;
  // Guarda la reserva tal como está, con todas sus columnas.
  seedReservation(reservation: StockReservation): Promise<void>;
  reservationOf(id: string): Promise<StockReservation | null>;
  levelOf(variantId: VariantId): Promise<{ onHand: number; reserved: number } | null>;
  setLevel(variantId: VariantId, onHand: number, reserved: number): Promise<void>;
  // Los eventos guardados con ese id de agregado (el de la reserva), en orden.
  eventsOfAggregate(id: string): Promise<Events>;
  // Desactiva un tipo de movimiento (en el fake no hace nada: no valida tipos al vender).
  deactivateType(code: string): Promise<void>;
  // Deja el comando APPLIED con un UPDATE directo, como si otro proceso lo hubiera resuelto.
  resolveCommand(commandId: string): Promise<void>;
  // Hace que registrar los efectos de un agotado falle siempre; devuelve la función que lo deshace.
  breakExhaustionRecording(): Promise<() => Promise<void>>;
}
type ReservationFactory = () => Promise<ReservationProcessingWorld> | ReservationProcessingWorld;

const HOLDER = 'pedido-1';
const TTL_MS = 1800 * 1000;

interface ReserveOptions {
  reservationId?: ReservationId;
  units?: number;
  lineNo?: number;
  holder?: string;
}

const reserveCommand = (variantId: VariantId, options: ReserveOptions = {}) =>
  ReservationCommand.reserve(
    {
      ...{ reservationId: options.reservationId ?? ReservationId.generate(), variantId },
      ...{
        units: options.units ?? 1,
        holderRef: HolderRef.of(options.holder ?? HOLDER),
        lineNo: options.lineNo ?? 1,
      },
    },
    T0
  );

// Encola un RESERVE y procesa el siguiente comando de la cola.
async function reserveOne(
  world: ReservationProcessingWorld,
  variantId: VariantId,
  options: ReserveOptions = {}
) {
  const command = reserveCommand(variantId, options);
  await world.reservationCommands.enqueueAll([command]);
  const result = await world.processing.processNext(decide, T0);
  return { command, result };
}

// Una fila de reserva del titular en ese estado, con sus columnas coherentes.
const reservationIn = (variantId: VariantId, status: ReservationStatus, lineNo = 9) => {
  const live = status === 'ACTIVE' || status === 'FROZEN';
  return StockReservation.restore({
    ...{ id: ReservationId.generate(), holderRef: HolderRef.of(HOLDER), lineNo, variantId },
    ...{ units: 1, status, saleFailed: false, expireAttempts: 0, expireRetryAt: null },
    rejectReason: status === 'REJECTED' ? 'INSUFFICIENT_STOCK' : null,
    expiresAt: status === 'REJECTED' ? null : later(TTL_MS),
    frozenUntil: null,
    ...{ createdAt: T0, updatedAt: T0, resolvedAt: live ? null : T0 },
  });
};

type Processed = Awaited<ReturnType<StockCommandProcessingPort['processNext']>>;
const outcomeOf = (result: Processed) => [
  result?.kind,
  result?.command.status,
  result?.command.rejectReason,
];

const typesOf = async (world: ReservationProcessingWorld, id: string) =>
  (await world.eventsOfAggregate(id)).map((event) => event.type);

function reserveStateCases(make: ReservationFactory): void {
  it('sin fila y con disponible: ACTIVE, APPLIED y reservation.activated', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    await world.setLevel(variantId, 2, 0);
    const { command, result } = await reserveOne(world, variantId);

    expect(outcomeOf(result)).toEqual(['RESERVATION', 'APPLIED', null]);
    expect((await world.reservationOf(command.reservationId.value))?.status).toBe('ACTIVE');
    expect(await typesOf(world, command.reservationId.value)).toEqual(['reservation.activated']);
  });

  it('sin fila y sin disponible: REJECTED con INSUFFICIENT_STOCK y reservation.rejected', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    await world.setLevel(variantId, 1, 1);
    const { command, result } = await reserveOne(world, variantId);

    expect(outcomeOf(result)).toEqual(['RESERVATION', 'REJECTED', 'INSUFFICIENT_STOCK']);
    const row = await world.reservationOf(command.reservationId.value);
    expect([row?.status, row?.rejectReason]).toEqual(['REJECTED', 'INSUFFICIENT_STOCK']);
    expect(await typesOf(world, command.reservationId.value)).toEqual(['reservation.rejected']);
  });
}

const STATES: ReservationStatus[] = ['ACTIVE', 'FROZEN', 'SOLD', 'RELEASED', 'EXPIRED', 'REJECTED'];

function reserveExistingCases(make: ReservationFactory): void {
  it.each(STATES)('con la fila %s: no cambia, NOT_APPLICABLE y sin evento', async (status) => {
    const world = await make();
    const variantId = await world.newVariant();
    await world.setLevel(variantId, 5, 1);
    const existing = reservationIn(variantId, status);
    await world.seedReservation(existing);
    const { result } = await reserveOne(world, variantId, { reservationId: existing.id });

    expect(outcomeOf(result)).toEqual(['RESERVATION', 'REJECTED', 'NOT_APPLICABLE']);
    const row = await world.reservationOf(existing.id.value);
    expect([row?.status, row?.units, row?.lineNo]).toEqual([status, 1, 9]);
    expect(await world.eventsOfAggregate(existing.id.value)).toEqual([]);
    expect(await world.levelOf(variantId)).toEqual({ onHand: 5, reserved: 1 });
  });
}

function reserveAcceptedCases(make: ReservationFactory): void {
  it('reserva aceptada: ACTIVE a 30 minutos, reservadas +1, disponible 1 y sin movimiento', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    await world.setLevel(variantId, 2, 0);
    const { command, result } = await reserveOne(world, variantId);

    const row = await world.reservationOf(command.reservationId.value);
    expect([row?.status, row?.expiresAt?.getTime()]).toEqual(['ACTIVE', later(TTL_MS).getTime()]);
    expect(await world.levelOf(variantId)).toEqual({ onHand: 2, reserved: 1 });
    expect([result?.command.status, result?.command.movementId]).toEqual(['APPLIED', null]);
    expect(await world.movementsOf(variantId)).toEqual([]);
  });

  it('un RESERVE aplicado deja la reserva ACTIVE, sube las reservadas y no crea movimiento', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    await world.setLevel(variantId, 1, 0);
    const { command, result } = await reserveOne(world, variantId);

    expect(result?.command.status).toBe('APPLIED');
    expect((await world.reservationOf(command.reservationId.value))?.status).toBe('ACTIVE');
    expect((await world.levelOf(variantId))?.reserved).toBe(1);
    expect(await world.movementsOf(variantId)).toEqual([]);
  });
}

function reserveRejectedCases(make: ReservationFactory): void {
  it('reserva rechazada: motivo en la fila y en el comando, y el stock no cambia', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    await world.setLevel(variantId, 0, 0);
    const { command, result } = await reserveOne(world, variantId);

    const row = await world.reservationOf(command.reservationId.value);
    expect([row?.status, row?.rejectReason]).toEqual(['REJECTED', 'INSUFFICIENT_STOCK']);
    expect(outcomeOf(result)).toEqual(['RESERVATION', 'REJECTED', 'INSUFFICIENT_STOCK']);
    expect(await world.levelOf(variantId)).toEqual({ onHand: 0, reserved: 0 });
  });

  it('una variante sin nivel queda en 0 y la reserva se rechaza con reservation.rejected', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    expect(await world.levelOf(variantId)).toBeNull();
    const { command } = await reserveOne(world, variantId);

    expect(await world.levelOf(variantId)).toEqual({ onHand: 0, reserved: 0 });
    const row = await world.reservationOf(command.reservationId.value);
    expect([row?.status, row?.rejectReason]).toEqual(['REJECTED', 'INSUFFICIENT_STOCK']);
    expect(await typesOf(world, command.reservationId.value)).toEqual(['reservation.rejected']);
  });
}

function reserveStockEventCases(make: ReservationFactory): void {
  it('un RESERVE rechazado no crea evento de cambio de stock y sí reservation.rejected', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    await world.setLevel(variantId, 0, 0);
    const { command } = await reserveOne(world, variantId);

    expect(await world.eventsOf(variantId)).toEqual([]);
    expect(await typesOf(world, command.reservationId.value)).toEqual(['reservation.rejected']);
  });
}

function reserveHeldLineCases(make: ReservationFactory): void {
  it.each(['ACTIVE', 'FROZEN'] as const)(
    'con la línea ocupada por una %s: LINE_ALREADY_HELD, stock igual y reservation.rejected',
    async (status) => {
      const world = await make();
      const variantId = await world.newVariant();
      await world.setLevel(variantId, 5, 1);
      await world.seedReservation(reservationIn(variantId, status, 1));
      const { command, result } = await reserveOne(world, variantId, { lineNo: 1 });

      expect(outcomeOf(result)).toEqual(['RESERVATION', 'REJECTED', 'LINE_ALREADY_HELD']);
      const row = await world.reservationOf(command.reservationId.value);
      expect([row?.status, row?.rejectReason]).toEqual(['REJECTED', 'LINE_ALREADY_HELD']);
      expect(await world.levelOf(variantId)).toEqual({ onHand: 5, reserved: 1 });
      expect(await typesOf(world, command.reservationId.value)).toEqual(['reservation.rejected']);
    }
  );
}

function reserveEventCases(make: ReservationFactory): void {
  it('reservation.activated lleva reserva, titular, línea, variante, unidades, estado y disponible', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    await world.setLevel(variantId, 3, 0);
    const { command } = await reserveOne(world, variantId, { units: 2, lineNo: 4 });

    const [event] = await world.eventsOfAggregate(command.reservationId.value);
    expect(event?.payload).toEqual({
      ...{ reservationId: command.reservationId.value, holderRef: HOLDER, lineNo: 4 },
      ...{ variantId: variantId.value, units: 2, status: 'ACTIVE', availableAfter: 1 },
      ...{ reason: null, occurredAt: T0.toISOString() },
    });
  });
}

function reserveRejectedEventCases(make: ReservationFactory): void {
  it('reservation.rejected lleva el motivo, el titular y la línea', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    await world.setLevel(variantId, 0, 0);
    const { command } = await reserveOne(world, variantId, { lineNo: 3 });

    const [event] = await world.eventsOfAggregate(command.reservationId.value);
    const { reason, holderRef, lineNo } = event?.payload ?? {};
    expect([event?.type, reason, holderRef, lineNo]).toEqual([
      'reservation.rejected',
      'INSUFFICIENT_STOCK',
      HOLDER,
      3,
    ]);
  });
}

// 50 RESERVE de 1 par, de 50 titulares distintos, procesados por 5 bucles a la vez.
async function contend(world: ReservationProcessingWorld, variantId: VariantId) {
  const commands = Array.from({ length: 50 }, (_, i) =>
    reserveCommand(variantId, { holder: `pedido-${i + 1}` })
  );
  await world.reservationCommands.enqueueAll(commands);
  await Promise.all(Array.from({ length: 5 }, () => drain(world)));
  await drain(world);
  return commands.map((command) => command.reservationId.value);
}

function laneContentionCases(make: ReservationFactory): void {
  it('50 reservas del último par: 1 ACTIVE, 49 REJECTED y el disponible nunca negativo', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    await world.setLevel(variantId, 1, 0);
    const ids = await contend(world, variantId);

    const rows = await Promise.all(ids.map((id) => world.reservationOf(id)));
    expect(rows.filter((row) => row?.status === 'ACTIVE')).toHaveLength(1);
    const rejected = rows.filter((row) => row?.rejectReason === 'INSUFFICIENT_STOCK');
    expect(rejected).toHaveLength(49);
    const events = (await Promise.all(ids.map((id) => world.eventsOfAggregate(id)))).flat();
    expect(events).toHaveLength(50);
    expect(events.every((event) => Number(event.payload.availableAfter) >= 0)).toBe(true);
    expect(await world.levelOf(variantId)).toEqual({ onHand: 1, reserved: 1 });
  }, 30_000);
}

function laneOrderCases(make: ReservationFactory): void {
  it('una reserva detrás de una salida pendiente: la salida primero y la reserva sin stock', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    await world.setLevel(variantId, 1, 0);
    const withdraw = await enqueue(world, variantId, 'WITHDRAW', 1);
    const reserve = reserveCommand(variantId);
    await world.reservationCommands.enqueueAll([reserve]);

    const results = await drain(world);
    expect(
      results.map((r) => [r.command.id.value, r.command.status, r.command.rejectReason])
    ).toEqual([
      [withdraw.id.value, 'APPLIED', null],
      [reserve.id.value, 'REJECTED', 'INSUFFICIENT_STOCK'],
    ]);
  });
}

function laneMixedCases(make: ReservationFactory): void {
  it('carril mezclado: ingreso, RESERVE y salida, uno a uno y en ese orden', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    const receive = await enqueue(world, variantId, 'RECEIVE', 5);
    const reserve = reserveCommand(variantId);
    await world.reservationCommands.enqueueAll([reserve]);
    const withdraw = await enqueue(world, variantId, 'WITHDRAW', 1);

    expect((await world.commands.queueStats()).pending).toBe(3);
    const results = await drain(world);
    expect(results.map((r) => r.command.id.value)).toEqual(
      [receive, reserve, withdraw].map((command) => command.id.value)
    );
    expect(results.map((r) => r.command.status)).toEqual(['APPLIED', 'APPLIED', 'APPLIED']);
  });
}

function laneAdjustCases(make: ReservationFactory): void {
  it('un ajuste a 1 física con 2 reservadas queda REJECTED con BELOW_RESERVED', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    await enqueue(world, variantId, 'RECEIVE', 3);
    await world.reservationCommands.enqueueAll([reserveCommand(variantId, { units: 2 })]);
    await drain(world);
    const adjust = await enqueue(world, variantId, 'ADJUST', 1);

    const [result] = await drain(world);
    expect([result?.command.id.value, result?.command.rejectReason]).toEqual([
      adjust.id.value,
      'BELOW_RESERVED',
    ]);
    expect(await world.levelOf(variantId)).toEqual({ onHand: 3, reserved: 2 });
  });
}

function laneCases(make: ReservationFactory): void {
  laneContentionCases(make);
  laneOrderCases(make);
  laneMixedCases(make);
  laneAdjustCases(make);
}

function reserveCases(make: ReservationFactory): void {
  reserveStateCases(make);
  reserveExistingCases(make);
  reserveAcceptedCases(make);
  reserveRejectedCases(make);
  reserveStockEventCases(make);
  reserveHeldLineCases(make);
  reserveEventCases(make);
  reserveRejectedEventCases(make);
}

// Encola un comando de reserva ya armado y procesa el siguiente de la cola.
async function processOne(
  world: ReservationProcessingWorld,
  command: ReservationCommand,
  now: Date = T0
) {
  await world.reservationCommands.enqueueAll([command]);
  return world.processing.processNext(decide, now);
}

// Decide con las políticas reales, pero lanza en las primeras `times` decisiones de reserva.
function failsFirst(times: number): ProcessingDeciders {
  let calls = 0;
  return {
    stock: StockPolicy.decide,
    reservation: (command, state, now, settings) => {
      if (calls++ < times) throw new Error('fallo simulado');
      return ReservationPolicy.decide(command, state, now, settings);
    },
  };
}

const releaseOf = (variantId: VariantId, reservationId: ReservationId, units = 1) =>
  ReservationCommand.release({ reservationId, variantId, units }, T0);

// Una fila sembrada en ese estado, con las reservadas coherentes (3 físicas, 1 reservada).
async function seededIn(world: ReservationProcessingWorld, status: ReservationStatus) {
  const variantId = await world.newVariant();
  await world.setLevel(variantId, 3, 1);
  const row = reservationIn(variantId, status);
  await world.seedReservation(row);
  return { variantId, row };
}

function releaseStateCases(make: ReservationFactory): void {
  it('sin fila: cierre previo RELEASED con 0 unidades y sin titular, APPLIED y sin evento', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    const reservationId = ReservationId.generate();
    const result = await processOne(world, releaseOf(variantId, reservationId));

    expect(outcomeOf(result)).toEqual(['RESERVATION', 'APPLIED', null]);
    const row = await world.reservationOf(reservationId.value);
    expect([row?.status, row?.units, row?.holderRef, row?.lineNo]).toEqual([
      'RELEASED',
      0,
      null,
      null,
    ]);
    expect(await world.eventsOfAggregate(reservationId.value)).toEqual([]);
  });
}

function releaseLiveCases(make: ReservationFactory): void {
  it.each(['ACTIVE', 'FROZEN'] as const)(
    'una %s queda RELEASED y devuelve sus unidades',
    async (status) => {
      const world = await make();
      const { variantId, row } = await seededIn(world, status);
      const result = await processOne(world, releaseOf(variantId, row.id));

      expect(outcomeOf(result)).toEqual(['RESERVATION', 'APPLIED', null]);
      expect((await world.reservationOf(row.id.value))?.status).toBe('RELEASED');
      expect(await world.levelOf(variantId)).toEqual({ onHand: 3, reserved: 0 });
      expect(await typesOf(world, row.id.value)).toEqual(['reservation.released']);
    }
  );
}

function releaseClosedCases(make: ReservationFactory): void {
  it.each(['SOLD', 'RELEASED', 'EXPIRED', 'REJECTED'] as const)(
    'una %s no cambia: NOT_APPLICABLE, stock igual y sin evento',
    async (status) => {
      const world = await make();
      const { variantId, row } = await seededIn(world, status);
      const result = await processOne(world, releaseOf(variantId, row.id));

      expect(outcomeOf(result)).toEqual(['RESERVATION', 'REJECTED', 'NOT_APPLICABLE']);
      expect((await world.reservationOf(row.id.value))?.status).toBe(status);
      expect(await world.levelOf(variantId)).toEqual({ onHand: 3, reserved: 1 });
      expect(await world.eventsOfAggregate(row.id.value)).toEqual([]);
    }
  );
}

function releaseUnitsCases(make: ReservationFactory): void {
  it('las unidades salen de la fila: un RELEASE de 2 para una ACTIVE de 1 baja las reservadas en 1', async () => {
    const world = await make();
    const { variantId, row } = await seededIn(world, 'ACTIVE');
    await processOne(world, releaseOf(variantId, row.id, 2));

    expect(await world.levelOf(variantId)).toEqual({ onHand: 3, reserved: 0 });
  });

  it('un pedido cancelado libera su par: RELEASED, reservadas −1, APPLIED y reservation.released', async () => {
    const world = await make();
    const { variantId, row } = await seededIn(world, 'ACTIVE');
    const result = await processOne(world, releaseOf(variantId, row.id));

    expect([result?.command.status, (await world.reservationOf(row.id.value))?.status]).toEqual([
      'APPLIED',
      'RELEASED',
    ]);
    expect((await world.levelOf(variantId))?.reserved).toBe(0);
    expect(await typesOf(world, row.id.value)).toEqual(['reservation.released']);
  });
}

function releaseOrderCases(make: ReservationFactory): void {
  it('un RELEASE que llega antes que su RESERVE: cierre previo y el RESERVE no aparta nada', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    await world.setLevel(variantId, 2, 0);
    const reservationId = ReservationId.generate();
    const release = await processOne(world, releaseOf(variantId, reservationId));
    const reserve = await processOne(world, reserveCommand(variantId, { reservationId }));

    expect([release?.command.status, outcomeOf(reserve)]).toEqual([
      'APPLIED',
      ['RESERVATION', 'REJECTED', 'NOT_APPLICABLE'],
    ]);
    const row = await world.reservationOf(reservationId.value);
    expect([row?.status, row?.units]).toEqual(['RELEASED', 0]);
    expect(await world.levelOf(variantId)).toEqual({ onHand: 2, reserved: 0 });
    expect(await world.eventsOfAggregate(reservationId.value)).toEqual([]);
  });
}

function releaseMovementCases(make: ReservationFactory): void {
  it('reservar y liberar un par sube y baja las reservadas sin crear movimiento', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    await world.setLevel(variantId, 2, 0);
    const reservationId = ReservationId.generate();
    await processOne(world, reserveCommand(variantId, { reservationId }));
    expect((await world.levelOf(variantId))?.reserved).toBe(1);
    await processOne(world, releaseOf(variantId, reservationId));

    expect(await world.levelOf(variantId)).toEqual({ onHand: 2, reserved: 0 });
    expect(await world.movementsOf(variantId)).toEqual([]);
  });
}

// Procesa el comando con el reloj avanzando una hora entre intentos, hasta agotar los de su tipo (5, o
// 12 en SELL y RELEASE).
async function exhaust(
  world: ReservationProcessingWorld,
  command: ReservationCommand,
  deciders: ProcessingDeciders = decide
) {
  await world.reservationCommands.enqueueAll([command]);
  let result = null;
  const { maxAttempts } = retryPolicyOf(command.type);
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    result = await world.processing.processNext(deciders, later(attempt * 3_600_000));
  }
  return result;
}

// Una ACTIVE de 1 par en una variante cuyas reservadas se pusieron a mano en 0.
async function outOfStep(world: ReservationProcessingWorld) {
  const variantId = await world.newVariant();
  const row = reservationIn(variantId, 'ACTIVE');
  await world.seedReservation(row);
  await world.setLevel(variantId, 3, 0);
  return { variantId, row };
}

function releaseOutOfStepCases(make: ReservationFactory): void {
  it('con las reservadas incoherentes, el RELEASE se agota sin tocar el stock ni la reserva', async () => {
    const world = await make();
    const { variantId, row } = await outOfStep(world);
    const result = await exhaust(world, releaseOf(variantId, row.id));

    expect(outcomeOf(result)).toEqual(['RESERVATION', 'REJECTED', 'PROCESSING_FAILED']);
    expect(await world.levelOf(variantId)).toEqual({ onHand: 3, reserved: 0 });
    expect((await world.reservationOf(row.id.value))?.status).toBe('ACTIVE');
  });
}

function releaseCases(make: ReservationFactory): void {
  releaseStateCases(make);
  releaseLiveCases(make);
  releaseClosedCases(make);
  releaseUnitsCases(make);
  releaseOrderCases(make);
  releaseMovementCases(make);
  releaseOutOfStepCases(make);
}

// El EXPIRE de la fila: su vencimiento vigente y su generación, salvo que se pidan otros.
const expireOf = (
  row: StockReservation,
  options: { units?: number; dueAt?: Date; generation?: number } = {}
) =>
  ReservationCommand.expire(
    {
      ...{ reservationId: row.id, variantId: row.variantId, units: options.units ?? 1 },
      dueAt: options.dueAt ?? row.dueAt() ?? T0,
      generation: options.generation ?? row.expireAttempts,
    },
    T0
  );

// La hora en que ya venció la ACTIVE sembrada (a 30 min); la FROZEN no tiene plazo.
const DUE_NOW = later(TTL_MS);

function expireStateCasesA(make: ReservationFactory): void {
  it('sin fila: sigue sin fila, NOT_APPLICABLE y sin evento', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    const missing = reservationIn(variantId, 'ACTIVE');
    const result = await processOne(world, expireOf(missing), DUE_NOW);

    expect(outcomeOf(result)).toEqual(['RESERVATION', 'REJECTED', 'NOT_APPLICABLE']);
    expect(await world.reservationOf(missing.id.value)).toBeNull();
    expect(await world.eventsOfAggregate(missing.id.value)).toEqual([]);
  });
}

function expireStateCasesB(make: ReservationFactory): void {
  it('una ACTIVE vencida queda EXPIRED y devuelve sus unidades', async () => {
    const world = await make();
    const { variantId, row } = await seededIn(world, 'ACTIVE');
    const result = await processOne(world, expireOf(row), DUE_NOW);

    expect(outcomeOf(result)).toEqual(['RESERVATION', 'APPLIED', null]);
    expect((await world.reservationOf(row.id.value))?.status).toBe('EXPIRED');
    expect(await world.levelOf(variantId)).toEqual({ onHand: 3, reserved: 0 });
    expect(await typesOf(world, row.id.value)).toEqual(['reservation.expired']);
  });
}

function expireStateCasesC(make: ReservationFactory): void {
  it('un EXPIRE sobre una FROZEN queda NOT_DUE a cualquier hora y no toca nada', async () => {
    const world = await make();
    const { variantId, row } = await seededIn(world, 'FROZEN');
    const result = await processOne(world, expireOf(row), later(7 * 86_400_000));

    expect(outcomeOf(result)).toEqual(['RESERVATION', 'REJECTED', 'NOT_DUE']);
    expect((await world.reservationOf(row.id.value))?.status).toBe('FROZEN');
    expect(await world.levelOf(variantId)).toEqual({ onHand: 3, reserved: 1 });
    expect(await world.eventsOfAggregate(row.id.value)).toEqual([]);
  });
}

function expireStateCases(make: ReservationFactory): void {
  expireStateCasesA(make);
  expireStateCasesB(make);
  expireStateCasesC(make);
}

function expireNotDueCases(make: ReservationFactory): void {
  it.each(['ACTIVE', 'FROZEN'] as const)(
    'una %s que aún no vence no cambia: NOT_DUE, stock igual y sin evento',
    async (status) => {
      const world = await make();
      const { variantId, row } = await seededIn(world, status);
      const result = await processOne(world, expireOf(row), T0);

      expect(outcomeOf(result)).toEqual(['RESERVATION', 'REJECTED', 'NOT_DUE']);
      expect((await world.reservationOf(row.id.value))?.status).toBe(status);
      expect(await world.levelOf(variantId)).toEqual({ onHand: 3, reserved: 1 });
      expect(await world.eventsOfAggregate(row.id.value)).toEqual([]);
    }
  );
}

function expireClosedCases(make: ReservationFactory): void {
  it.each(['SOLD', 'RELEASED', 'EXPIRED', 'REJECTED'] as const)(
    'una %s no cambia: NOT_APPLICABLE y sin evento',
    async (status) => {
      const world = await make();
      const { variantId, row } = await seededIn(world, status);
      const result = await processOne(world, expireOf(row, { dueAt: T0 }), DUE_NOW);

      expect(outcomeOf(result)).toEqual(['RESERVATION', 'REJECTED', 'NOT_APPLICABLE']);
      expect((await world.reservationOf(row.id.value))?.status).toBe(status);
      expect(await world.levelOf(variantId)).toEqual({ onHand: 3, reserved: 1 });
      expect(await world.eventsOfAggregate(row.id.value)).toEqual([]);
    }
  );
}

function expireUnitsCases(make: ReservationFactory): void {
  it('las unidades salen de la fila: un EXPIRE de 2 para una ACTIVE de 1 baja las reservadas en 1', async () => {
    const world = await make();
    const { variantId, row } = await seededIn(world, 'ACTIVE');
    await processOne(world, expireOf(row, { units: 2 }), DUE_NOW);

    expect(await world.levelOf(variantId)).toEqual({ onHand: 3, reserved: 0 });
  });

  it('con las reservadas incoherentes, el EXPIRE se agota sin tocar el stock ni la reserva', async () => {
    const world = await make();
    const { variantId, row } = await outOfStep(world);
    const result = await exhaust(world, expireOf(row));

    expect(outcomeOf(result)).toEqual(['RESERVATION', 'REJECTED', 'PROCESSING_FAILED']);
    expect(await world.levelOf(variantId)).toEqual({ onHand: 3, reserved: 0 });
    expect((await world.reservationOf(row.id.value))?.status).toBe('ACTIVE');
  });
}

function expireGenerationCases(make: ReservationFactory): void {
  it('un NOT_DUE del vencimiento vigente y la generación de la fila la avanza y espera 60 s', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    const base = reservationIn(variantId, 'ACTIVE');
    const row = StockReservation.restore({ ...base.snapshot, expireAttempts: 2 });
    await world.seedReservation(row);
    await processOne(world, expireOf(row), T0);

    const after = await world.reservationOf(row.id.value);
    expect([after?.expireAttempts, after?.expireRetryAt?.getTime()]).toEqual([
      3,
      later(60_000).getTime(),
    ]);
  });
}

function expireChangedDueCases(make: ReservationFactory): void {
  it('un NOT_DUE de un vencimiento que ya cambió no escribe nada', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    const active = reservationIn(variantId, 'ACTIVE');
    const frozen = StockReservation.restore({
      ...reservationIn(variantId, 'FROZEN').snapshot,
      id: active.id,
    });
    await world.seedReservation(frozen);
    await processOne(world, expireOf(active), T0);

    const after = await world.reservationOf(active.id.value);
    expect([after?.status, after?.expireAttempts, after?.expireRetryAt]).toEqual([
      'FROZEN',
      0,
      null,
    ]);
  });
}

function expireCases(make: ReservationFactory): void {
  expireStateCases(make);
  expireNotDueCases(make);
  expireClosedCases(make);
  expireUnitsCases(make);
  expireGenerationCases(make);
  expireChangedDueCases(make);
}

const sellOf = (row: StockReservation, units = 1, confirmedBy = 'u-atencion') =>
  ReservationCommand.sell(
    {
      ...{ reservationId: row.id, variantId: row.variantId, units },
      ...{ orderNumber: '7', confirmedBy },
    },
    T0
  );

// Otra venta de la misma reserva con otra clave: la cola la trata como un comando distinto.
const sellAgain = (sell: ReservationCommand) =>
  ReservationCommand.restore({
    ...sell.snapshot,
    id: CommandId.generate(),
    idempotencyKey: IdempotencyKey.of(`${sell.idempotencyKey.value}:2`),
  });

const levelAndRow = async (world: ReservationProcessingWorld, row: StockReservation) => [
  await world.levelOf(row.variantId),
  (await world.reservationOf(row.id.value))?.status,
];

function sellStateCases(make: ReservationFactory): void {
  it('sin fila: no crea fila, stock igual, NOT_APPLICABLE y sin evento', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    await world.setLevel(variantId, 3, 1);
    const missing = reservationIn(variantId, 'ACTIVE');
    const result = await processOne(world, sellOf(missing));

    expect(outcomeOf(result)).toEqual(['RESERVATION', 'REJECTED', 'NOT_APPLICABLE']);
    expect(await levelAndRow(world, missing)).toEqual([{ onHand: 3, reserved: 1 }, undefined]);
    expect(await world.eventsOf(variantId)).toEqual([]);
    expect(await world.eventsOfAggregate(missing.id.value)).toEqual([]);
  });
}

function sellLiveCases(make: ReservationFactory): void {
  it.each(['ACTIVE', 'FROZEN'] as const)(
    'una %s queda SOLD con su movimiento y dos eventos',
    async (status) => {
      const world = await make();
      const { variantId, row } = await seededIn(world, status);
      const result = await processOne(world, sellOf(row));

      expect(outcomeOf(result)).toEqual(['RESERVATION', 'APPLIED', null]);
      expect(await levelAndRow(world, row)).toEqual([{ onHand: 2, reserved: 0 }, 'SOLD']);
      const [movement] = await world.movementsOf(variantId);
      expect([movement?.type, movement?.typeCode.value, movement?.delta]).toEqual([
        'WITHDRAW',
        'SALE',
        -1,
      ]);
      expect((await world.eventsOf(variantId)).map((e) => e.type)).toEqual(['stock.applied']);
      expect(await typesOf(world, row.id.value)).toEqual(['reservation.sold']);
    }
  );
}

function sellClosedCases(make: ReservationFactory): void {
  it.each([
    ['SOLD', []],
    ['RELEASED', ['reservation.sale_rejected']],
    ['EXPIRED', ['reservation.sale_rejected']],
    ['REJECTED', ['reservation.sale_rejected']],
  ] as const)('una %s no cambia: NOT_APPLICABLE y eventos %j', async (status, types) => {
    const world = await make();
    const { row } = await seededIn(world, status);
    const result = await processOne(world, sellOf(row));

    expect(outcomeOf(result)).toEqual(['RESERVATION', 'REJECTED', 'NOT_APPLICABLE']);
    expect(await levelAndRow(world, row)).toEqual([{ onHand: 3, reserved: 1 }, status]);
    expect(await typesOf(world, row.id.value)).toEqual(types);
    expect(await world.movementsOf(row.variantId)).toEqual([]);
  });
}

function sellUnitsCases(make: ReservationFactory): void {
  it('las unidades salen de la fila: un SELL de 2 para una ACTIVE de 1 deja 2 físicas y −1', async () => {
    const world = await make();
    const { variantId, row } = await seededIn(world, 'ACTIVE');
    await processOne(world, sellOf(row, 2));

    expect(await world.levelOf(variantId)).toEqual({ onHand: 2, reserved: 0 });
    expect((await world.movementsOf(variantId)).map((m) => m.delta)).toEqual([-1]);
  });

  it('una línea vendida (SOLD) también ocupa la línea: LINE_ALREADY_HELD', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    await world.setLevel(variantId, 5, 0);
    await world.seedReservation(reservationIn(variantId, 'SOLD', 1));
    const { command, result } = await reserveOne(world, variantId, { lineNo: 1 });

    expect(outcomeOf(result)).toEqual(['RESERVATION', 'REJECTED', 'LINE_ALREADY_HELD']);
    expect(await world.levelOf(variantId)).toEqual({ onHand: 5, reserved: 0 });
    expect(await typesOf(world, command.reservationId.value)).toEqual(['reservation.rejected']);
  });
}

function sellFrozenLongCases(make: ReservationFactory): void {
  it('vender una FROZEN congelada hace 7 días la deja SOLD', async () => {
    const world = await make();
    const { row } = await seededIn(world, 'FROZEN');
    const result = await processOne(world, sellOf(row), later(7 * 86_400_000));

    expect(outcomeOf(result)).toEqual(['RESERVATION', 'APPLIED', null]);
    expect((await world.reservationOf(row.id.value))?.status).toBe('SOLD');
  });
}

function sellFrozenCases(make: ReservationFactory): void {
  it('vender una FROZEN de 1 par con 3 físicas y 1 reservada deja 2 y 0, y un movimiento de saldo 2', async () => {
    const world = await make();
    const { variantId, row } = await seededIn(world, 'FROZEN');
    await processOne(world, sellOf(row));

    expect(await levelAndRow(world, row)).toEqual([{ onHand: 2, reserved: 0 }, 'SOLD']);
    const [movement] = await world.movementsOf(variantId);
    expect([movement?.type, movement?.typeCode.value, movement?.balanceAfter]).toEqual([
      'WITHDRAW',
      'SALE',
      2,
    ]);
  });

  it('vender el último par reservado deja 0 físicas y 0 reservadas', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    await world.setLevel(variantId, 1, 1);
    const row = reservationIn(variantId, 'ACTIVE');
    await world.seedReservation(row);
    await processOne(world, sellOf(row));

    expect(await levelAndRow(world, row)).toEqual([{ onHand: 0, reserved: 0 }, 'SOLD']);
  });
}

function sellTwiceCases(make: ReservationFactory): void {
  it('la venta pedida dos veces descuenta una sola vez y la segunda no publica', async () => {
    const world = await make();
    const { variantId, row } = await seededIn(world, 'ACTIVE');
    const sell = sellOf(row);
    await processOne(world, sell);
    const events = (await world.eventsOfAggregate(row.id.value)).length;
    const second = await processOne(world, sellAgain(sell));

    expect(outcomeOf(second)).toEqual(['RESERVATION', 'REJECTED', 'NOT_APPLICABLE']);
    expect(await world.movementsOf(variantId)).toHaveLength(1);
    expect(await world.levelOf(variantId)).toEqual({ onHand: 2, reserved: 0 });
    expect(await world.eventsOfAggregate(row.id.value)).toHaveLength(events);
  });
}

function sellDeactivatedCases(make: ReservationFactory): void {
  it('con el tipo SALE desactivado, la venta se aplica igual con SALE', async () => {
    const world = await make();
    const { variantId, row } = await seededIn(world, 'ACTIVE');
    await world.deactivateType('SALE');
    const result = await processOne(world, sellOf(row));

    expect(result?.command.status).toBe('APPLIED');
    expect((await world.movementsOf(variantId)).map((m) => m.typeCode.value)).toEqual(['SALE']);
  });
}

const ORDERS = [
  ['ACTIVE', 'SELL'],
  ['ACTIVE', 'EXPIRE'],
] as const;

function sellOverdueCases(make: ReservationFactory): void {
  it.each(ORDERS)('una %s vencida sin barrer: gana el primero, %s', async (status, first) => {
    const world = await make();
    const { row } = await seededIn(world, status);
    const [sell, expire] = [sellOf(row), expireOf(row)];
    await world.reservationCommands.enqueueAll(first === 'SELL' ? [sell, expire] : [expire, sell]);
    const results = await drain(world, DUE_NOW);

    const loser = first === 'SELL' ? expire : sell;
    const lost = results.find((r) => r.command.id.equals(loser.id));
    const winner = first === 'SELL' ? 'SOLD' : 'EXPIRED';
    expect((await world.reservationOf(row.id.value))?.status).toBe(winner);
    expect([lost?.command.status, lost?.command.rejectReason]).toEqual([
      'REJECTED',
      'NOT_APPLICABLE',
    ]);
  });
}

function sellFrozenOverdueCases(make: ReservationFactory): void {
  it.each(['SELL', 'EXPIRE'] as const)(
    'una FROZEN con un EXPIRE en la cola: la venta gana con %s primero y el EXPIRE queda NOT_DUE',
    async (first) => {
      const world = await make();
      const { row } = await seededIn(world, 'FROZEN');
      const [sell, expire] = [sellOf(row), expireOf(row)];
      await world.reservationCommands.enqueueAll(
        first === 'SELL' ? [sell, expire] : [expire, sell]
      );
      const results = await drain(world, DUE_NOW);

      const lost = results.find((r) => r.command.id.equals(expire.id));
      expect((await world.reservationOf(row.id.value))?.status).toBe('SOLD');
      expect([lost?.command.status, lost?.command.rejectReason]).toEqual(
        first === 'SELL' ? ['REJECTED', 'NOT_APPLICABLE'] : ['REJECTED', 'NOT_DUE']
      );
    }
  );
}

function sellRetryCases(make: ReservationFactory): void {
  it('una venta sobrevive a un fallo corto: 7 fallos y el octavo intento la aplica', async () => {
    const world = await make();
    const { row } = await seededIn(world, 'FROZEN');
    const deciders = failsFirst(7);
    await world.reservationCommands.enqueueAll([sellOf(row)]);
    let result = null;
    for (let attempt = 1; attempt <= 8; attempt++) {
      result = await world.processing.processNext(deciders, later(attempt * 3_600_000));
    }

    expect(outcomeOf(result)).toEqual(['RESERVATION', 'APPLIED', null]);
    expect((await world.reservationOf(row.id.value))?.status).toBe('SOLD');
  });
}

function sellWithoutRowCases(make: ReservationFactory): void {
  it('la venta de una reserva sin fila no publica nada', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    await world.setLevel(variantId, 3, 1);
    const missing = reservationIn(variantId, 'ACTIVE');
    const result = await processOne(world, sellOf(missing));

    expect(outcomeOf(result)).toEqual(['RESERVATION', 'REJECTED', 'NOT_APPLICABLE']);
    expect(await world.levelOf(variantId)).toEqual({ onHand: 3, reserved: 1 });
    expect(await world.eventsOfAggregate(missing.id.value)).toEqual([]);
  });
}

function sellPreClosedCases(make: ReservationFactory): void {
  it('un SELL sobre el cierre previo de una reserva sin fila no publica y no se reintenta', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    await world.setLevel(variantId, 3, 1);
    const reservationId = ReservationId.generate();
    await processOne(world, releaseOf(variantId, reservationId));
    const sell = ReservationCommand.sell(
      { ...{ reservationId, variantId, units: 1 }, ...{ orderNumber: '7', confirmedBy: 'u-x' } },
      T0
    );
    const result = await processOne(world, sell);

    expect(outcomeOf(result)).toEqual(['RESERVATION', 'REJECTED', 'NOT_APPLICABLE']);
    const row = await world.reservationOf(reservationId.value);
    expect([row?.status, row?.units]).toEqual(['RELEASED', 0]);
    expect(await world.levelOf(variantId)).toEqual({ onHand: 3, reserved: 1 });
    expect(await world.eventsOfAggregate(reservationId.value)).toEqual([]);
  });
}

function sellEventCases(make: ReservationFactory): void {
  it('la venta de un par reservado crea un solo stock.applied de −1 WITHDRAW y un reservation.sold', async () => {
    const world = await make();
    const { variantId, row } = await seededIn(world, 'ACTIVE');
    await processOne(world, sellOf(row));

    const applied = await world.eventsOf(variantId);
    expect(applied.map((e) => [e.type, e.payload.delta, e.payload.kind])).toEqual([
      ['stock.applied', -1, 'WITHDRAW'],
    ]);
    expect(await typesOf(world, row.id.value)).toEqual(['reservation.sold']);
  });
}

// Un RESERVE y su RELEASE, un RESERVE y su EXPIRE vencido, y un RESERVE y su SELL.
async function fullCycle(world: ReservationProcessingWorld, variantId: VariantId) {
  const ids = [ReservationId.generate(), ReservationId.generate(), ReservationId.generate()];
  const reserves = ids.map((id, i) =>
    reserveCommand(variantId, { reservationId: id, lineNo: i + 1 })
  );
  await world.reservationCommands.enqueueAll(reserves);
  await drain(world);
  const rows = await Promise.all(ids.map((id) => world.reservationOf(id.value)));
  await world.reservationCommands.enqueueAll([
    releaseOf(variantId, ids[0] as ReservationId),
    expireOf(rows[1] as StockReservation),
    sellOf(rows[2] as StockReservation),
  ]);
  await drain(world, DUE_NOW);
}

function sellHistoryCases(make: ReservationFactory): void {
  it('solo la venta escribe en el historial', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    await world.setLevel(variantId, 5, 0);
    await fullCycle(world, variantId);

    const movements = await world.movementsOf(variantId);
    expect(movements.map((m) => [m.type, m.typeCode.value, m.delta])).toEqual([
      ['WITHDRAW', 'SALE', -1],
    ]);
  });

  it('el movimiento de la venta lleva como operador a quien confirmó el pago', async () => {
    const world = await make();
    const { variantId, row } = await seededIn(world, 'ACTIVE');
    await processOne(world, sellOf(row, 1, 'persona-atencion'));

    expect((await world.movementsOf(variantId)).map((m) => m.operator.value)).toEqual([
      'persona-atencion',
    ]);
  });
}

function sellOutOfStepCases(make: ReservationFactory): void {
  it('con las reservadas incoherentes, el SELL se agota sin tocar el stock ni la reserva', async () => {
    const world = await make();
    const { variantId, row } = await outOfStep(world);
    const result = await exhaust(world, sellOf(row));

    expect(outcomeOf(result)).toEqual(['RESERVATION', 'REJECTED', 'PROCESSING_FAILED']);
    expect(await levelAndRow(world, row)).toEqual([{ onHand: 3, reserved: 0 }, 'ACTIVE']);
    expect(await world.movementsOf(variantId)).toEqual([]);
  });
}

function sellCases(make: ReservationFactory): void {
  sellStateCases(make);
  sellLiveCases(make);
  sellClosedCases(make);
  sellUnitsCases(make);
  sellFrozenCases(make);
  sellFrozenLongCases(make);
  sellFrozenOverdueCases(make);
  sellRetryCases(make);
  sellTwiceCases(make);
  sellDeactivatedCases(make);
  sellOverdueCases(make);
  sellWithoutRowCases(make);
  sellPreClosedCases(make);
  sellEventCases(make);
  sellHistoryCases(make);
  sellOutOfStepCases(make);
}

// Agota el comando con el decisor que siempre lanza y devuelve el resultado del último intento.
const exhaustFailing = (world: ReservationProcessingWorld, command: ReservationCommand) =>
  exhaust(world, command, alwaysThrows);

// Decisores que lanzan y, en el último intento, dejan el comando APPLIED como lo haría otro proceso.
function resolvedByOther(world: ReservationProcessingWorld, pending: Promise<void>[], last = 5) {
  let calls = 0;
  const fail = (command: { id: CommandId }): never => {
    calls += 1;
    if (calls === last) pending.push(world.resolveCommand(command.id.value));
    throw new Error('fallo simulado');
  };
  return { stock: fail, reservation: fail } as ProcessingDeciders;
}

function exhaustedReserveCases(make: ReservationFactory): void {
  it('un RESERVE agotado deja el comando y la reserva REJECTED con PROCESSING_FAILED y lo publica', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    const reserve = reserveCommand(variantId);
    const result = await exhaustFailing(world, reserve);

    expect(outcomeOf(result)).toEqual(['RESERVATION', 'REJECTED', 'PROCESSING_FAILED']);
    const row = await world.reservationOf(reserve.reservationId.value);
    expect([row?.status, row?.rejectReason]).toEqual(['REJECTED', 'PROCESSING_FAILED']);
    const events = await world.eventsOfAggregate(reserve.reservationId.value);
    expect(events.map((e) => [e.type, e.payload.reason])).toEqual([
      ['reservation.rejected', 'PROCESSING_FAILED'],
    ]);
  });
}

function exhaustedPreClosedCases(make: ReservationFactory): void {
  it('un RESERVE agotado con una fila de cierre previo no la toca y publica un solo rechazo', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    const reservationId = ReservationId.generate();
    await world.seedReservation(StockReservation.preClosed(reservationId, variantId, T0));
    const result = await exhaustFailing(world, reserveCommand(variantId, { reservationId }));

    expect(outcomeOf(result)).toEqual(['RESERVATION', 'REJECTED', 'PROCESSING_FAILED']);
    const row = await world.reservationOf(reservationId.value);
    expect([row?.status, row?.units]).toEqual(['RELEASED', 0]);
    expect(await typesOf(world, reservationId.value)).toEqual(['reservation.rejected']);
  });
}

function exhaustedSellCases(make: ReservationFactory): void {
  it('un SELL agotado de una FROZEN la marca con la venta fallida y publica un solo rechazo', async () => {
    const world = await make();
    const { variantId, row } = await seededIn(world, 'FROZEN');
    const result = await exhaustFailing(world, sellOf(row));

    expect(outcomeOf(result)).toEqual(['RESERVATION', 'REJECTED', 'PROCESSING_FAILED']);
    const after = await world.reservationOf(row.id.value);
    expect([after?.status, after?.saleFailed]).toEqual(['FROZEN', true]);
    expect(await world.levelOf(variantId)).toEqual({ onHand: 3, reserved: 1 });
    const events = await world.eventsOfAggregate(row.id.value);
    expect(events.map((e) => [e.type, e.payload.reason])).toEqual([
      ['reservation.sale_rejected', 'PROCESSING_FAILED'],
    ]);
  });

  it('un SELL agotado sin fila no crea ninguna ni publica', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    const missing = reservationIn(variantId, 'ACTIVE');
    const result = await exhaustFailing(world, sellOf(missing));

    expect(outcomeOf(result)).toEqual(['RESERVATION', 'REJECTED', 'PROCESSING_FAILED']);
    expect(await world.reservationOf(missing.id.value)).toBeNull();
    expect(await world.eventsOfAggregate(missing.id.value)).toEqual([]);
  });
}

function exhaustedResolvedCases(make: ReservationFactory): void {
  it('un RESERVE agotado que otro proceso ya resolvió sigue APPLIED, sin fila ni evento', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    const reserve = reserveCommand(variantId);
    const pending: Promise<void>[] = [];
    const result = await exhaust(world, reserve, resolvedByOther(world, pending));
    await Promise.all(pending);

    expect(result?.command.status).toBe('APPLIED');
    expect(await world.reservationOf(reserve.reservationId.value)).toBeNull();
    expect(await world.eventsOfAggregate(reserve.reservationId.value)).toEqual([]);
  });

  it('un SELL agotado que otro proceso ya resolvió sigue APPLIED y la reserva no cambia', async () => {
    const world = await make();
    const { row } = await seededIn(world, 'FROZEN');
    const pending: Promise<void>[] = [];
    const result = await exhaust(world, sellOf(row), resolvedByOther(world, pending, 12));
    await Promise.all(pending);

    expect(result?.command.status).toBe('APPLIED');
    const after = await world.reservationOf(row.id.value);
    expect([after?.status, after?.saleFailed]).toEqual(['FROZEN', false]);
    expect(await world.eventsOfAggregate(row.id.value)).toEqual([]);
  });
}

function exhaustedReleaseCases(make: ReservationFactory): void {
  it('un RELEASE agotado no publica y la reserva sigue ACTIVE', async () => {
    const world = await make();
    const { variantId, row } = await seededIn(world, 'ACTIVE');
    const result = await exhaustFailing(world, releaseOf(variantId, row.id));

    expect(outcomeOf(result)).toEqual(['RESERVATION', 'REJECTED', 'PROCESSING_FAILED']);
    expect((await world.reservationOf(row.id.value))?.status).toBe('ACTIVE');
    expect(await world.eventsOfAggregate(row.id.value)).toEqual([]);
  });
}

// La última pasada de `exhaust` resuelve el comando a esta hora.
const LAST_TRY = later(5 * 3_600_000);

function exhaustedExpireCases(make: ReservationFactory): void {
  it('un EXPIRE de generación 2 agotado avanza a la 3, espera 60 s y no publica', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    await world.setLevel(variantId, 3, 1);
    const base = reservationIn(variantId, 'ACTIVE');
    const row = StockReservation.restore({ ...base.snapshot, expireAttempts: 2 });
    await world.seedReservation(row);
    await exhaustFailing(world, expireOf(row));

    const after = await world.reservationOf(row.id.value);
    expect([after?.status, after?.expireAttempts]).toEqual(['ACTIVE', 3]);
    expect(after?.expireRetryAt?.getTime()).toBe(LAST_TRY.getTime() + 60_000);
    expect(await world.eventsOfAggregate(row.id.value)).toEqual([]);
  });
}

function exhaustedChangedDueCases(make: ReservationFactory): void {
  it('un EXPIRE agotado de un vencimiento que ya cambió no escribe nada', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    const active = reservationIn(variantId, 'ACTIVE');
    const frozen = StockReservation.restore({
      ...reservationIn(variantId, 'FROZEN').snapshot,
      id: active.id,
    });
    await world.seedReservation(frozen);
    await exhaustFailing(world, expireOf(active));

    const after = await world.reservationOf(active.id.value);
    expect([after?.status, after?.expireAttempts, after?.expireRetryAt]).toEqual([
      'FROZEN',
      0,
      null,
    ]);
  });
}

function exhaustedCases(make: ReservationFactory): void {
  exhaustedReserveCases(make);
  exhaustedPreClosedCases(make);
  exhaustedSellCases(make);
  exhaustedResolvedCases(make);
  exhaustedReleaseCases(make);
  exhaustedExpireCases(make);
  exhaustedChangedDueCases(make);
}

// Un RESERVE de A agotado con `throwsFor(A)` y un RECEIVE de B pendiente detrás.
async function exhaustBesideReceive(world: ReservationProcessingWorld) {
  const [a, b] = [await world.newVariant(), await world.newVariant()];
  const reserve = reserveCommand(a);
  await world.reservationCommands.enqueueAll([reserve]);
  const receive = await enqueue(world, b, 'RECEIVE', 2);
  let result = null;
  for (let attempt = 1; attempt <= 5; attempt++) {
    result = await world.processing.processNext(throwsFor(a.value), later(attempt * 3_600_000));
  }
  return { reserve, receive, result };
}

function recordingFailsCases(make: ReservationFactory): void {
  it('si registrar el agotamiento falla, el RESERVE queda REJECTED sin efectos y la cola sigue', async () => {
    const world = await make();
    const restore = await world.breakExhaustionRecording();
    try {
      const { reserve, receive, result } = await exhaustBesideReceive(world);
      expect(outcomeOf(result)).toEqual(['RESERVATION', 'REJECTED', 'PROCESSING_FAILED']);
      expect(await world.reservationOf(reserve.reservationId.value)).toBeNull();
      expect(await world.eventsOfAggregate(reserve.reservationId.value)).toEqual([]);
      const next = await world.processing.processNext(decide, later(6 * 3_600_000));
      expect([next?.command.id.value, next?.command.status]).toEqual([receive.id.value, 'APPLIED']);
    } finally {
      await restore();
    }
  });
}

// Suite de contrato de los comandos de reserva sobre el puerto de procesamiento.
export function reservationProcessingContract(label: string, make: ReservationFactory): void {
  describe(`StockCommandProcessingPort, comandos de reserva: ${label}`, () => {
    reserveCases(make);
    laneCases(make);
    releaseCases(make);
    expireCases(make);
    sellCases(make);
    exhaustedCases(make);
    recordingFailsCases(make);
  });
}
