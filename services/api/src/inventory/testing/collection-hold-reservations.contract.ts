import {
  StockReservation,
  type StockReservationProps,
} from '../domain/entities/stock-reservation.entity.js';
import { ReservationId, type VariantId } from '../domain/value-objects/ids.vo.js';
import { HolderRef } from '../domain/value-objects/reservation-values.js';
import type { ReservationsWorld } from './stock-reservations-repository.contract.js';

type Factory = () => Promise<ReservationsWorld> | ReservationsWorld;

const NOW = new Date('2026-11-10T10:00:00Z');
const at = (seconds: number): Date => new Date(NOW.getTime() + seconds * 1000);
const HOLDER = 'pedido-cobro';
const CAP = 86_400;
const TTL = 1_800;
const EXTRA = 1_800;
const EXT = { seconds: EXTRA, capSeconds: CAP };
let line = 0;

// Una reserva ACTIVE del titular que vence a los 30 minutos, salvo lo que se cambie.
const reservation = (
  variantId: VariantId,
  change: Partial<StockReservationProps> = {}
): StockReservation =>
  StockReservation.restore({
    ...{ id: ReservationId.generate(), holderRef: HolderRef.of(HOLDER), lineNo: ++line },
    ...{ variantId, units: 1, status: 'ACTIVE', rejectReason: null, saleFailed: false },
    ...{ expireAttempts: 0, expireRetryAt: null, expiresAt: at(TTL), frozenUntil: null },
    ...{ createdAt: NOW, updatedAt: NOW, resolvedAt: null },
    ...change,
  });

async function seeded(make: Factory, change: Partial<StockReservationProps> = {}) {
  const world = await make();
  const item = reservation(await world.newVariant(), change);
  await world.seed(item);
  return { world, id: item.id.value };
}

const expiresAt = async (world: ReservationsWorld, id: string) =>
  (await world.rowOf(id))?.expiresAt ?? null;

function holdCases(make: Factory): void {
  // CH «Take a case with a held order» (lado del repositorio)
  it('tomar alarga la reserva hasta el tope desde la primera toma y cuenta la que cambió', async () => {
    const { world, id } = await seeded(make);

    expect(await world.reservations.holdForCollection(HOLDER, NOW, CAP)).toBe(1);

    const row = await world.rowOf(id);
    expect([row?.expiresAt, row?.heldSince]).toEqual([at(CAP), NOW]);
  });

  // CH «Taken again later»
  it('tomar otra vez más tarde no corre el tope', async () => {
    const { world, id } = await seeded(make);
    await world.reservations.holdForCollection(HOLDER, NOW, CAP);

    await world.reservations.holdForCollection(HOLDER, at(3600), CAP);

    const row = await world.rowOf(id);
    expect([row?.expiresAt, row?.heldSince]).toEqual([at(CAP), NOW]);
  });

  it('tomar no baja un vencimiento que ya pasaba del tope', async () => {
    const { world, id } = await seeded(make, { expiresAt: at(2 * CAP) });

    await world.reservations.holdForCollection(HOLDER, NOW, CAP);

    expect(await expiresAt(world, id)).toEqual(at(2 * CAP));
  });
}

function releaseCases(make: Factory): void {
  // CH «Return after taking»
  it('devolver deja el plazo normal desde ahora y conserva la primera toma', async () => {
    const { world, id } = await seeded(make);
    await world.reservations.holdForCollection(HOLDER, NOW, CAP);

    expect(await world.reservations.releaseCollectionHold(HOLDER, at(3600), TTL)).toBe(1);

    const row = await world.rowOf(id);
    expect([row?.expiresAt, row?.heldSince]).toEqual([at(3600 + TTL), NOW]);
  });

  it('volver a tomar tras devolver no da otro día: el tope sigue contado desde la primera toma', async () => {
    const { world, id } = await seeded(make);
    await world.reservations.holdForCollection(HOLDER, NOW, CAP);
    await world.reservations.releaseCollectionHold(HOLDER, at(3600), TTL);

    await world.reservations.holdForCollection(HOLDER, at(3700), CAP);

    expect(await expiresAt(world, id)).toEqual(at(CAP));
  });

  it('devolver nunca deja un plazo mayor que el que tenía', async () => {
    const { world, id } = await seeded(make, { heldSince: NOW, expiresAt: at(600) });

    await world.reservations.releaseCollectionHold(HOLDER, NOW, TTL);

    expect(await expiresAt(world, id)).toEqual(at(600));
  });

  releaseEdgeCases(make);
}

function releaseEdgeCases(make: Factory): void {
  it('devolver una reserva que nadie tomó no cambia nada', async () => {
    const { world, id } = await seeded(make);

    expect(await world.reservations.releaseCollectionHold(HOLDER, NOW, 60)).toBe(0);

    expect(await expiresAt(world, id)).toEqual(at(TTL));
  });
}

function attachmentCases(make: Factory): void {
  // CH «First attachment»
  it('un adjunto suma la prórroga y la deja anotada', async () => {
    const { world, id } = await seeded(make);

    expect(await world.reservations.extendForAttachment(HOLDER, NOW, EXT)).toBe(1);

    const row = await world.rowOf(id);
    expect([row?.expiresAt, row?.attachmentExtendedAt]).toEqual([at(TTL + EXTRA), NOW]);
  });

  // CH «Second attachment»
  it('un segundo adjunto no alarga otra vez', async () => {
    const { world, id } = await seeded(make);
    await world.reservations.extendForAttachment(HOLDER, NOW, EXT);

    expect(await world.reservations.extendForAttachment(HOLDER, at(60), EXT)).toBe(0);

    expect(await expiresAt(world, id)).toEqual(at(TTL + EXTRA));
  });
}

function attachmentCapCases(make: Factory): void {
  it('con el caso tomado, un adjunto suma 30 minutos si no llega al tope', async () => {
    const { world, id } = await seeded(make);
    await world.reservations.holdForCollection(HOLDER, NOW, CAP);
    await world.reservations.releaseCollectionHold(HOLDER, at(3600), TTL);

    expect(await world.reservations.extendForAttachment(HOLDER, at(3600), EXT)).toBe(1);

    expect(await expiresAt(world, id)).toEqual(at(3600 + TTL + EXTRA));
  });

  it('con el caso tomado y la reserva en el tope, el adjunto no cambia nada ni gasta la prórroga', async () => {
    const { world, id } = await seeded(make);
    await world.reservations.holdForCollection(HOLDER, NOW, CAP);

    expect(await world.reservations.extendForAttachment(HOLDER, at(60), EXT)).toBe(0);

    const row = await world.rowOf(id);
    expect([row?.expiresAt, row?.attachmentExtendedAt]).toEqual([at(CAP), null]);
  });

  it('a menos de 30 minutos del tope, el adjunto llega al tope y no pasa', async () => {
    const { world, id } = await seeded(make, { heldSince: NOW, expiresAt: at(CAP - 600) });

    expect(await world.reservations.extendForAttachment(HOLDER, at(60), EXT)).toBe(1);

    expect(await expiresAt(world, id)).toEqual(at(CAP));
  });

  attachmentCapCases2(make);
}

function attachmentCapCases2(make: Factory): void {
  it('el adjunto en el tope y la devolución después dejan la prórroga disponible', async () => {
    const { world, id } = await seeded(make);
    await world.reservations.holdForCollection(HOLDER, NOW, CAP);
    await world.reservations.extendForAttachment(HOLDER, at(60), EXT);
    await world.reservations.releaseCollectionHold(HOLDER, at(120), TTL);

    expect(await world.reservations.extendForAttachment(HOLDER, at(120), EXT)).toBe(1);

    expect(await expiresAt(world, id)).toEqual(at(120 + TTL + EXTRA));
  });
}

type Write = (world: ReservationsWorld) => Promise<number>;

const WRITES: [string, Write][] = [
  ['tomar', (w) => w.reservations.holdForCollection(HOLDER, NOW, CAP)],
  ['devolver', (w) => w.reservations.releaseCollectionHold(HOLDER, NOW, TTL)],
  ['adjunto', (w) => w.reservations.extendForAttachment(HOLDER, NOW, EXT)],
];

const UNCHANGED: [string, Partial<StockReservationProps>][] = [
  ['vencida', { heldSince: at(-3600), expiresAt: at(-1) }],
  ['FROZEN', { status: 'FROZEN', heldSince: at(-3600), expiresAt: null }],
  ['SOLD', { status: 'SOLD', heldSince: at(-3600), expiresAt: null, resolvedAt: NOW }],
  ['de otro titular', { holderRef: HolderRef.of('otro-pedido'), heldSince: at(-3600) }],
];

async function threeReservations(make: Factory) {
  const world = await make();
  const variantId = await world.newVariant();
  for (const _ of [1, 2, 3]) await world.seed(reservation(variantId));
  return world;
}

function untouchedCases(make: Factory): void {
  describe.each(UNCHANGED)('una reserva %s', (_name, change) => {
    it.each(WRITES)('no cambia con %s y devuelve 0', async (_write, write) => {
      const { world, id } = await seeded(make, change);
      const before = await world.rowOf(id);

      expect(await write(world)).toBe(0);

      expect((await world.rowOf(id))?.snapshot).toEqual(before?.snapshot);
    });
  });

  it('cada escritura cuenta todas las reservas del titular que cambió', async () => {
    // Una a una: sobre Postgres cada mundo reinicia la misma base, y la segunda dejaría sin filas a la primera.
    const held = await threeReservations(make);
    expect(await held.reservations.holdForCollection(HOLDER, NOW, CAP)).toBe(3);

    const extended = await threeReservations(make);
    expect(await extended.reservations.extendForAttachment(HOLDER, NOW, EXT)).toBe(3);
  });
}

// Casos de las tres escrituras de «en cobro»: los cumplen el fake y Postgres.
export function collectionHoldCases(make: Factory): void {
  describe('«en cobro»', () => {
    describe('tomar', () => {
      holdCases(make);
    });
    describe('devolver', () => {
      releaseCases(make);
    });
    describe('adjunto', () => {
      attachmentCases(make);
    });
    describe('adjunto y tope', () => {
      attachmentCapCases(make);
    });
    describe('lo que no cambia', () => {
      untouchedCases(make);
    });
  });
}
