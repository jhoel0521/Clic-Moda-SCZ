import { collectionHoldCases } from './collection-hold-reservations.contract.js';
import { ReservationCommand } from '../domain/entities/reservation-command.entity.js';
import {
  StockReservation,
  type StockReservationProps,
} from '../domain/entities/stock-reservation.entity.js';
import type { ReservationCommandsRepository } from '../domain/reservation-commands.repository.port.js';
import type { StockReservationsRepository } from '../domain/stock-reservations.repository.port.js';
import type { RejectReason } from '../domain/value-objects/command-values.js';
import { ReservationId, type VariantId } from '../domain/value-objects/ids.vo.js';
import { HolderRef } from '../domain/value-objects/reservation-values.js';

export interface ReservationsWorld {
  reservations: StockReservationsRepository;
  commands: ReservationCommandsRepository;
  newVariant(): Promise<VariantId>;
  // Guarda la reserva tal como está, con todas sus columnas.
  seed(reservation: StockReservation): Promise<void>;
  rowOf(id: string): Promise<StockReservation | null>;
  // Fija `expire_attempts` y `expire_retry_at` de la fila.
  setExpiryState(reservationId: string, attempts: number, retryAt: Date | null): Promise<void>;
  // Deja REJECTED el comando con esa clave.
  rejectCommand(key: string, reason: RejectReason, at: Date): Promise<void>;
}
type Factory = () => Promise<ReservationsWorld> | ReservationsWorld;

const NOW = new Date('2026-11-10T10:00:00Z');
const at = (seconds: number): Date => new Date(NOW.getTime() + seconds * 1000);
const HOLDER = 'pedido-1';
let lastLine = 0;

// Una reserva ACTIVE del titular, con una línea propia, salvo lo que se cambie.
const reservation = (
  variantId: VariantId,
  change: Partial<StockReservationProps> = {}
): StockReservation =>
  StockReservation.restore({
    ...{ id: ReservationId.generate(), holderRef: HolderRef.of(HOLDER), lineNo: ++lastLine },
    ...{ variantId, units: 1, status: 'ACTIVE', rejectReason: null, saleFailed: false },
    ...{ expireAttempts: 0, expireRetryAt: null, expiresAt: at(1800), frozenUntil: null },
    ...{ createdAt: NOW, updatedAt: NOW, resolvedAt: null },
    ...change,
  });

async function seedAll(world: ReservationsWorld, list: StockReservation[]): Promise<void> {
  for (const item of list) await world.seed(item);
}

const statusOf = async (world: ReservationsWorld, id: string) =>
  (await world.rowOf(id))?.status ?? null;

const freeze = (world: ReservationsWorld, ids: string[], now: Date = NOW) =>
  world.reservations.freezeAll(HOLDER, ids, now);

function freezeHoldCases(make: Factory): void {
  it('dos reservas ACTIVE quedan FROZEN sin plazo', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    const [a, b] = [reservation(variantId), reservation(variantId)];
    await seedAll(world, [a, b]);

    expect(await freeze(world, [a.id.value, b.id.value])).toBe(true);
    const rows = [await world.rowOf(a.id.value), await world.rowOf(b.id.value)];
    expect(rows.map((row) => [row?.status, row?.frozenUntil])).toEqual([
      ['FROZEN', null],
      ['FROZEN', null],
    ]);
  });

  it('congelar otra vez, aunque pasen 7 días, da true y la deja sin plazo', async () => {
    const world = await make();
    const a = reservation(await world.newVariant());
    await world.seed(a);
    await freeze(world, [a.id.value]);

    expect(await freeze(world, [a.id.value], at(7 * 86400))).toBe(true);
    expect([
      (await world.rowOf(a.id.value))?.status,
      (await world.rowOf(a.id.value))?.frozenUntil,
    ]).toEqual(['FROZEN', null]);
  });
}

function freezeOverdueCases(make: Factory): void {
  it('una de dos ya vencida: false y ninguna cambia', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    const [a, b] = [reservation(variantId), reservation(variantId, { expiresAt: NOW })];
    await seedAll(world, [a, b]);

    expect(await freeze(world, [a.id.value, b.id.value])).toBe(false);
    expect([await statusOf(world, a.id.value), await statusOf(world, b.id.value)]).toEqual([
      'ACTIVE',
      'ACTIVE',
    ]);
  });

  it('una FROZEN sin plazo y una de antes con el plazo pasado: true', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    const held = reservation(variantId, { status: 'FROZEN', frozenUntil: null });
    const old = reservation(variantId, { status: 'FROZEN', frozenUntil: NOW });
    await seedAll(world, [held, old]);

    expect(await freeze(world, [held.id.value, old.id.value], at(7 * 86400))).toBe(true);
  });
}

const closed = (status: 'SOLD' | 'RELEASED' | 'EXPIRED') => (variantId: VariantId) =>
  reservation(variantId, { status, resolvedAt: NOW });

const REFUSED: [string, (variantId: VariantId) => StockReservation | null][] = [
  ['de otro titular', (variantId) => reservation(variantId, { holderRef: HolderRef.of('otro') })],
  ['sin fila', () => null],
  ['SOLD', closed('SOLD')],
  ['RELEASED', closed('RELEASED')],
  ['EXPIRED', closed('EXPIRED')],
  [
    'REJECTED',
    (variantId) =>
      reservation(variantId, {
        ...{ status: 'REJECTED', rejectReason: 'INSUFFICIENT_STOCK' },
        ...{ expiresAt: null, resolvedAt: NOW },
      }),
  ],
];

function freezeRefusedCases(make: Factory): void {
  it.each(REFUSED)(
    'con una reserva %s junto a una ACTIVE: false y ninguna cambia',
    async (_, build) => {
      const world = await make();
      const variantId = await world.newVariant();
      const [mine, other] = [reservation(variantId), build(variantId)];
      await seedAll(world, other ? [mine, other] : [mine]);
      const otherId = other?.id.value ?? ReservationId.generate().value;

      expect(await freeze(world, [mine.id.value, otherId])).toBe(false);
      expect([await statusOf(world, mine.id.value), await statusOf(world, otherId)]).toEqual([
        'ACTIVE',
        other?.status ?? null,
      ]);
    }
  );
}

function freezeListCases(make: Factory): void {
  it('el mismo id dos veces congela una vez y da true', async () => {
    const world = await make();
    const a = reservation(await world.newVariant());
    await world.seed(a);

    expect(await freeze(world, [a.id.value, a.id.value])).toBe(true);
    expect(await statusOf(world, a.id.value)).toBe('FROZEN');
  });

  it('con una lista vacía da true y nada cambia', async () => {
    const world = await make();
    const a = reservation(await world.newVariant());
    await world.seed(a);

    expect(await freeze(world, [])).toBe(true);
    expect(await statusOf(world, a.id.value)).toBe('ACTIVE');
  });
}

const expiryState = async (world: ReservationsWorld, id: string) => {
  const row = await world.rowOf(id);
  return [row?.expireAttempts, row?.expireRetryAt?.getTime() ?? null];
};

function freezeExpiryStateCases(make: Factory): void {
  it('congelar una ACTIVE reinicia su vencimiento; otra vez sobre una FROZEN no lo cambia', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    const retry = { expireAttempts: 2, expireRetryAt: at(30) };
    const active = reservation(variantId, retry);
    const frozen = reservation(variantId, { ...retry, status: 'FROZEN', frozenUntil: at(600) });
    await seedAll(world, [active, frozen]);

    expect(await freeze(world, [active.id.value, frozen.id.value])).toBe(true);
    expect(await expiryState(world, active.id.value)).toEqual([0, null]);
    expect(await expiryState(world, frozen.id.value)).toEqual([2, at(30).getTime()]);
  });
}

function freezeCases(make: Factory): void {
  freezeHoldCases(make);
  freezeOverdueCases(make);
  freezeRefusedCases(make);
  freezeListCases(make);
  freezeExpiryStateCases(make);
}

// Lo que el titular tiene: dos intentos de la línea 1, una venta fallida en la 2, un RESERVE sin fila
// en la 3 y un cierre previo (sin titular) en la 4.
async function seedHolder(world: ReservationsWorld, variantId: VariantId) {
  const sold = reservation(variantId, { lineNo: 1, status: 'SOLD', resolvedAt: NOW });
  const rejected = reservation(variantId, {
    ...{ lineNo: 1, status: 'REJECTED', rejectReason: 'LINE_ALREADY_HELD' },
    ...{ expiresAt: null, createdAt: at(1), resolvedAt: at(1) },
  });
  const failed = reservation(variantId, {
    ...{ lineNo: 2, status: 'FROZEN', frozenUntil: null, saleFailed: true },
  });
  const target = { variantId, units: 1, holderRef: HolderRef.of(HOLDER), lineNo: 3 };
  const reserve = ReservationCommand.reserve(
    { ...target, reservationId: ReservationId.generate() },
    NOW
  );
  await world.commands.enqueueAll([reserve]);
  await seedAll(world, [sold, rejected, failed]);
  await world.seed(StockReservation.preClosed(ReservationId.generate(), variantId, NOW));
  return [sold, rejected, failed];
}

function holderCasesA(make: Factory): void {
  it('lee por titular con línea, estado, motivo, vencimientos y venta fallida', async () => {
    const world = await make();
    const seeded = await seedHolder(world, await world.newVariant());

    expect(await world.reservations.findByHolder(HOLDER)).toEqual(
      seeded.map((row) => ({
        ...{ reservationId: row.id.value, lineNo: row.lineNo, status: row.status },
        ...{ rejectReason: row.rejectReason, expiresAt: row.expiresAt },
        ...{ frozenUntil: row.frozenUntil, saleFailed: row.saleFailed, salePending: false },
      }))
    );
  });
}

function holderCasesB(make: Factory): void {
  it('salePending es true con un SELL PENDING de la reserva y false una vez resuelto', async () => {
    const world = await make();
    const frozen = reservation(await world.newVariant(), { status: 'FROZEN', frozenUntil: null });
    await world.seed(frozen);
    const target = { reservationId: frozen.id, variantId: frozen.variantId, units: 1 };
    const sell = ReservationCommand.sell({ ...target, orderNumber: '7', confirmedBy: 'u-1' }, NOW);
    await world.commands.enqueueAll([sell]);
    const pending = await world.reservations.findByHolder(HOLDER);
    await world.rejectCommand(`SELL:${frozen.id.value}`, 'PROCESSING_FAILED', NOW);

    expect(pending.map((row) => row.salePending)).toEqual([true]);
    expect((await world.reservations.findByHolder(HOLDER)).map((r) => r.salePending)).toEqual([
      false,
    ]);
  });
}

function holderCases(make: Factory): void {
  holderCasesA(make);
  holderCasesB(make);
}

// Vencidas: `count` reservas ACTIVE que vencieron hace 1, 2, ... segundos, sembradas de la más nueva a
// la más vieja para que el orden no salga del orden de inserción.
async function seedOverdue(world: ReservationsWorld, count: number, change = {}) {
  const variantId = await world.newVariant();
  const list = Array.from({ length: count }, (_, i) =>
    reservation(variantId, { expiresAt: at(-(i + 1)), ...change })
  );
  await seedAll(world, list);
  return list.reverse();
}

const dueIds = async (world: ReservationsWorld, now: Date = NOW, limit = 100) =>
  (await world.reservations.findDue(now, limit)).map((due) => due.reservationId);

function dueOrderCases(make: Factory): void {
  it('de 150 vencidas devuelve las 100 que vencieron primero, en ese orden', async () => {
    const world = await make();
    const overdue = await seedOverdue(world, 150);

    expect(await dueIds(world)).toEqual(overdue.slice(0, 100).map((r) => r.id.value));
  });

  it('salta las que tienen un EXPIRE pendiente', async () => {
    const world = await make();
    const [first, second] = await seedOverdue(world, 2);
    const expire = ReservationCommand.expire(
      {
        ...{ reservationId: first!.id, variantId: first!.variantId },
        ...{ units: 1, dueAt: first!.expiresAt as Date, generation: 0 },
      },
      NOW
    );
    await world.commands.enqueueAll([expire]);

    expect(await dueIds(world)).toEqual([second!.id.value]);
  });
}

function dueRowCases(make: Factory): void {
  it('una FROZEN no vence nunca: findDue a los 7 días no la trae', async () => {
    const world = await make();
    const frozen = reservation(await world.newVariant(), {
      ...{ status: 'FROZEN', expiresAt: at(1800), frozenUntil: null },
    });
    await world.seed(frozen);

    expect(await dueIds(world, at(7 * 86400))).toEqual([]);
  });

  it('devuelve la reserva con su variante, unidades y generation = expire_attempts', async () => {
    const world = await make();
    const [overdue] = await seedOverdue(world, 1, { units: 3 });
    await world.setExpiryState(overdue!.id.value, 3, null);

    expect(await world.reservations.findDue(NOW, 100)).toEqual([
      {
        ...{ reservationId: overdue!.id.value, variantId: overdue!.variantId.value },
        ...{ units: 3, dueAt: at(-1), generation: 3 },
      },
    ]);
  });
}

function dueWaitCases(make: Factory): void {
  it('la espera de un minuto es exacta', async () => {
    const world = await make();
    const [overdue] = await seedOverdue(world, 1);
    await world.setExpiryState(overdue!.id.value, 5, at(60));

    expect(await dueIds(world, at(59))).toEqual([]);
    const [due] = await world.reservations.findDue(at(60), 100);
    expect([due?.reservationId, due?.generation]).toEqual([overdue!.id.value, 5]);
  });

  it('deferExpiry la aparta hasta esa hora', async () => {
    const world = await make();
    const [overdue] = await seedOverdue(world, 1);
    await world.reservations.deferExpiry(overdue!.id.value, at(60));

    expect(await dueIds(world)).toEqual([]);
    expect(await dueIds(world, at(60))).toEqual([overdue!.id.value]);
  });
}

function dueWaitingCases(make: Factory): void {
  it('las que esperan tras un fallo no tapan a una vencida nueva', async () => {
    const world = await make();
    await seedOverdue(world, 100, { expireRetryAt: at(60) });
    const fresh = reservation(await world.newVariant(), { expiresAt: NOW });
    await world.seed(fresh);

    expect(await dueIds(world)).toEqual([fresh.id.value]);
  });
}

function dueCases(make: Factory): void {
  dueOrderCases(make);
  dueRowCases(make);
  dueWaitCases(make);
  dueWaitingCases(make);
}

function overdueCases(make: Factory): void {
  it('vencida hace 60 s cuenta y hace 59 s no', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    const list = [at(-60), at(-59)].map((expiresAt) => reservation(variantId, { expiresAt }));
    await seedAll(world, list);

    expect(await world.reservations.overdueCount(NOW)).toBe(1);
  });

  it('una FROZEN retenida no cuenta como vencida, aunque pasen 7 días', async () => {
    const world = await make();
    const frozen = reservation(await world.newVariant(), {
      ...{ status: 'FROZEN', expiresAt: at(-60), frozenUntil: null },
    });
    await world.seed(frozen);

    expect(await world.reservations.overdueCount(at(7 * 86400))).toBe(0);
  });
}

function overdueReleaseCases(make: Factory): void {
  it('una ACTIVE sin vencer cuyo RELEASE agotó sus reintentos cuenta', async () => {
    const world = await make();
    const active = reservation(await world.newVariant());
    await world.seed(active);
    const target = { reservationId: active.id, variantId: active.variantId, units: 1 };
    await world.commands.enqueueAll([ReservationCommand.release(target, NOW)]);
    await world.rejectCommand(`RELEASE:${active.id.value}`, 'PROCESSING_FAILED', NOW);

    expect(await world.reservations.overdueCount(NOW)).toBe(1);
  });
}

// Suite de contrato: toda implementación del puerto (fake en memoria y TypeORM) debe pasarla.
export function stockReservationsRepositoryContract(label: string, make: Factory): void {
  describe(`StockReservationsRepository: ${label}`, () => {
    freezeCases(make);
    holderCases(make);
    dueCases(make);
    overdueCases(make);
    overdueReleaseCases(make);
    collectionHoldCases(make);
  });
}
