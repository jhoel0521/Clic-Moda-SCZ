import { IllegalReservationTransitionError } from '../errors/inventory.errors.js';
import { ReservationId, VariantId } from '../value-objects/ids.vo.js';
import { EXPIRE_RETRY_SECONDS, HolderRef } from '../value-objects/reservation-values.js';
import { StockReservation, type StockReservationProps } from './stock-reservation.entity.js';

const NOW = new Date('2026-11-10T10:00:00Z');
const at = (seconds: number): Date => new Date(NOW.getTime() + seconds * 1000);

const input = (): Parameters<typeof StockReservation.activate>[0] => ({
  id: ReservationId.generate(),
  holderRef: HolderRef.of('order-1'),
  lineNo: 1,
  variantId: VariantId.generate(),
  units: 2,
});

const active = (ttl = 1800): StockReservation => StockReservation.activate(input(), NOW, ttl);

const withProps = (r: StockReservation, patch: Partial<StockReservationProps>): StockReservation =>
  StockReservation.restore({ ...r.snapshot, ...patch });

describe('StockReservation: fábricas', () => {
  it('activate deja ACTIVE con el vencimiento a now + TTL', () => {
    const reservation = active(1800);
    expect(reservation.status).toBe('ACTIVE');
    expect(reservation.expiresAt).toEqual(at(1800));
    expect([reservation.frozenUntil, reservation.resolvedAt]).toEqual([null, null]);
    expect([reservation.expireAttempts, reservation.saleFailed]).toEqual([0, false]);
  });

  it('rejected deja REJECTED con el motivo, resuelta y sin fechas de vencimiento', () => {
    const reservation = StockReservation.rejected(input(), 'INSUFFICIENT_STOCK', NOW);
    expect([reservation.status, reservation.rejectReason]).toEqual([
      'REJECTED',
      'INSUFFICIENT_STOCK',
    ]);
    expect([reservation.expiresAt, reservation.frozenUntil]).toEqual([null, null]);
    expect([reservation.resolvedAt, reservation.units]).toEqual([NOW, 2]);
  });
});

describe('StockReservation: cierre previo', () => {
  it('preClosed deja RELEASED con 0 unidades, sin titular, línea ni fechas', () => {
    const id = ReservationId.generate();
    const reservation = StockReservation.preClosed(id, VariantId.generate(), NOW);
    expect([reservation.status, reservation.units, reservation.resolvedAt]).toEqual([
      'RELEASED',
      0,
      NOW,
    ]);
    expect([reservation.holderRef, reservation.lineNo]).toEqual([null, null]);
    expect([reservation.expiresAt, reservation.frozenUntil]).toEqual([null, null]);
  });
});

describe('StockReservation: lecturas', () => {
  it('canFreeze es false para una ACTIVE con expiresAt igual a now', () => {
    expect(active(0).canFreeze(NOW)).toBe(false);
    expect(active(1).canFreeze(NOW)).toBe(true);
  });

  it('canFreeze es false para una FROZEN con su plazo alcanzado y true si sigue vigente', () => {
    const frozen = active();
    frozen.freeze(NOW, 900);
    expect(frozen.canFreeze(at(900))).toBe(false);
    expect(frozen.canFreeze(at(899))).toBe(true);
  });

  it('isDue usa frozenUntil en una FROZEN y expiresAt en una ACTIVE', () => {
    const reservation = active(1800);
    reservation.freeze(NOW, 900);
    expect([reservation.isDue(at(899)), reservation.isDue(at(900))]).toEqual([false, true]);
    expect([active(10).isDue(at(9)), active(10).isDue(at(10))]).toEqual([false, true]);
  });

  it('dueAt es nulo en una cerrada', () => {
    const reservation = active();
    reservation.close('SOLD', at(5));
    expect([reservation.dueAt(), reservation.isDue(at(99999))]).toEqual([null, false]);
  });
});

describe('StockReservation: freeze', () => {
  it('congela una ACTIVE con 900 s y reinicia la generación del vencimiento', () => {
    const reservation = withProps(active(), { expireAttempts: 2, expireRetryAt: at(60) });
    reservation.freeze(NOW, 900);
    expect(reservation.status).toBe('FROZEN');
    expect(reservation.frozenUntil).toEqual(at(900));
    expect([reservation.expireAttempts, reservation.expireRetryAt]).toEqual([0, null]);
  });

  it('congelar de nuevo una FROZEN vigente no mueve el plazo ni la generación', () => {
    const reservation = active();
    reservation.freeze(NOW, 900);
    const frozen = withProps(reservation, { expireAttempts: 1 });
    frozen.freeze(at(100), 900);
    expect(frozen.frozenUntil).toEqual(at(900));
    expect(frozen.expireAttempts).toBe(1);
  });

  it('lanza si no puede congelar', () => {
    expect(() => active(0).freeze(NOW, 900)).toThrow(IllegalReservationTransitionError);
    const sold = active();
    sold.close('SOLD', NOW);
    expect(() => sold.freeze(NOW, 900)).toThrow(IllegalReservationTransitionError);
  });
});

describe('StockReservation: vencimiento', () => {
  it('advanceExpiry con el vencimiento y la generación vigentes avanza y reprograma', () => {
    const reservation = withProps(active(), { expireAttempts: 3 });
    const dueMs = reservation.expiresAt!.getTime();
    expect(reservation.advanceExpiry(dueMs, 3, at(2000))).toBe(true);
    expect(reservation.expireAttempts).toBe(4);
    expect(reservation.expireRetryAt).toEqual(at(2000 + EXPIRE_RETRY_SECONDS));
  });

  it('advanceExpiry con otro vencimiento o con otra generación no cambia nada', () => {
    const reservation = withProps(active(), { expireAttempts: 3 });
    const dueMs = reservation.expiresAt!.getTime();
    expect(reservation.advanceExpiry(dueMs + 1, 3, at(2000))).toBe(false);
    expect(reservation.advanceExpiry(dueMs, 2, at(2000))).toBe(false);
    expect([reservation.expireAttempts, reservation.expireRetryAt]).toEqual([3, null]);
  });
});

describe('StockReservation: venta fallida', () => {
  it('advanceExpiry sobre una cerrada devuelve false', () => {
    const reservation = active();
    const dueMs = reservation.expiresAt!.getTime();
    reservation.close('EXPIRED', at(2000));
    expect(reservation.advanceExpiry(dueMs, 0, at(2001))).toBe(false);
  });

  it('markSaleFailed marca una viva y devuelve false en una cerrada', () => {
    const live = active();
    expect([live.markSaleFailed(NOW), live.saleFailed]).toEqual([true, true]);
    const released = active();
    released.close('RELEASED', NOW);
    expect([released.markSaleFailed(NOW), released.saleFailed]).toEqual([false, false]);
  });
});

describe('StockReservation: close', () => {
  it('cierra una ACTIVE o una FROZEN y fija resolvedAt', () => {
    const reservation = active();
    reservation.close('EXPIRED', at(5));
    expect([reservation.status, reservation.resolvedAt]).toEqual(['EXPIRED', at(5)]);
    const frozen = active();
    frozen.freeze(NOW, 900);
    frozen.close('SOLD', at(6));
    expect(frozen.status).toBe('SOLD');
  });

  it('desde un final lanza', () => {
    const reservation = active();
    reservation.close('SOLD', NOW);
    expect(() => reservation.close('RELEASED', NOW)).toThrow(IllegalReservationTransitionError);
  });
});
