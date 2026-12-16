import { ReservationCommand } from './entities/reservation-command.entity.js';
import { StockLevel } from './entities/stock-level.entity.js';
import { StockReservation } from './entities/stock-reservation.entity.js';
import {
  RESERVATION_ACTIVATED,
  RESERVATION_EXPIRED,
  RESERVATION_RELEASED,
  RESERVATION_REJECTED,
  RESERVATION_SALE_REJECTED,
  RESERVATION_SOLD,
} from './events/reservation-events.js';
import {
  ReservationPolicy,
  type ReservationDecision,
  type ReservationSettings,
} from './reservation-policy.js';
import { ReservationId, VariantId } from './value-objects/ids.vo.js';
import { HolderRef } from './value-objects/reservation-values.js';
import { ReorderLevel } from './value-objects/stock-values.vo.js';

const NOW = new Date('2026-11-10T10:00:00Z');
const at = (seconds: number): Date => new Date(NOW.getTime() + seconds * 1000);
const SETTINGS: ReservationSettings = { ttlSeconds: 1800 };
const ids = { reservationId: ReservationId.generate(), variantId: VariantId.generate() };
const rowInput = {
  id: ids.reservationId,
  holderRef: HolderRef.of('order-1'),
  lineNo: 1,
  variantId: ids.variantId,
  units: 1,
};

const level = (onHand: number, reserved = 0): StockLevel =>
  StockLevel.restore({
    variantId: ids.variantId,
    onHand,
    reserved,
    location: null,
    reorderLevel: ReorderLevel.of(0),
  });

const live = (): StockReservation => StockReservation.activate(rowInput, NOW, 1800);
const frozen = (): StockReservation => {
  const row = live();
  row.freeze(NOW);
  return row;
};
const closedRow = (status: 'SOLD' | 'RELEASED' | 'EXPIRED'): StockReservation => {
  const row = live();
  row.close(status, NOW);
  return row;
};
const rejectedRow = (): StockReservation =>
  StockReservation.rejected(rowInput, 'INSUFFICIENT_STOCK', NOW);

const reserveCmd = (units = 1): ReservationCommand =>
  ReservationCommand.reserve({ ...ids, units, holderRef: HolderRef.of('order-1'), lineNo: 1 }, NOW);
const releaseCmd = (units = 1): ReservationCommand =>
  ReservationCommand.release({ ...ids, units }, NOW);
const expireCmd = (units = 1): ReservationCommand =>
  ReservationCommand.expire({ ...ids, units, dueAt: NOW, generation: 0 }, NOW);
const sellCmd = (units = 1): ReservationCommand =>
  ReservationCommand.sell({ ...ids, units, orderNumber: 'P-1', confirmedBy: 'u-1' }, NOW);

const decide = (
  command: ReservationCommand,
  reservation: StockReservation | null,
  options: { lineHeld?: boolean; onHand?: number; reserved?: number; now?: Date } = {}
): ReservationDecision => {
  const state = {
    reservation,
    lineHeld: options.lineHeld ?? false,
    level: level(options.onHand ?? 10, options.reserved ?? 0),
  };
  return ReservationPolicy.decide(command, state, options.now ?? NOW, SETTINGS);
};

const summary = (d: ReservationDecision): unknown[] => [
  d.outcome,
  d.rejectReason,
  d.write,
  d.reservation?.status ?? null,
  d.reservedDelta,
  d.onHandDelta,
  d.fact,
];

function reserveCases(): void {
  it('D2: RESERVE sin fila, línea libre y stock suficiente crea ACTIVE', () => {
    const d = decide(reserveCmd(3), null, { onHand: 5 });
    expect(summary(d)).toEqual(['APPLIED', null, 'INSERT', 'ACTIVE', 3, 0, RESERVATION_ACTIVATED]);
  });

  it('D2: RESERVE sin fila y unidades mayores al disponible crea REJECTED INSUFFICIENT_STOCK', () => {
    const d = decide(reserveCmd(4), null, { onHand: 5, reserved: 2 });
    const expected = ['REJECTED', 'INSUFFICIENT_STOCK', 'INSERT', 'REJECTED', 0, 0];
    expect(summary(d)).toEqual([...expected, RESERVATION_REJECTED]);
    expect(d.reservation?.rejectReason).toBe('INSUFFICIENT_STOCK');
  });

  it('D2: RESERVE sin fila con la línea ocupada crea REJECTED LINE_ALREADY_HELD, antes que el stock', () => {
    const d = decide(reserveCmd(99), null, { lineHeld: true, onHand: 1 });
    const expected = ['REJECTED', 'LINE_ALREADY_HELD', 'INSERT', 'REJECTED', 0, 0];
    expect(summary(d)).toEqual([...expected, RESERVATION_REJECTED]);
    expect(d.reservation?.rejectReason).toBe('LINE_ALREADY_HELD');
  });

  it('D2: RESERVE con fila no cambia nada', () => {
    const d = decide(reserveCmd(), closedRow('RELEASED'));
    expect(summary(d)).toEqual(['REJECTED', 'NOT_APPLICABLE', 'NONE', 'RELEASED', 0, 0, null]);
  });
}

function releaseCases(): void {
  it('D2: RELEASE sobre ACTIVE o FROZEN pasa a RELEASED y libera', () => {
    for (const row of [live(), frozen()]) {
      const expected = ['APPLIED', null, 'UPDATE', 'RELEASED', -1, 0, RESERVATION_RELEASED];
      expect(summary(decide(releaseCmd(), row))).toEqual(expected);
    }
  });

  it('D2: RELEASE sin fila inserta el cierre previo sin evento', () => {
    const d = decide(releaseCmd(), null);
    expect(summary(d)).toEqual(['APPLIED', null, 'INSERT', 'RELEASED', 0, 0, null]);
    expect(d.reservation?.units).toBe(0);
  });
}

function releaseFinalCases(): void {
  it('D2: RELEASE sobre un final no cambia nada', () => {
    for (const row of [
      closedRow('SOLD'),
      closedRow('RELEASED'),
      closedRow('EXPIRED'),
      rejectedRow(),
    ]) {
      const d = decide(releaseCmd(), row);
      expect([d.outcome, d.rejectReason, d.write, d.fact]).toEqual([
        'REJECTED',
        'NOT_APPLICABLE',
        'NONE',
        null,
      ]);
    }
  });
}

function expireCases(): void {
  it('D2: EXPIRE sobre una viva que ya vence pasa a EXPIRED', () => {
    const d = decide(expireCmd(), live(), { now: at(1800) });
    expect(summary(d)).toEqual(['APPLIED', null, 'UPDATE', 'EXPIRED', -1, 0, RESERVATION_EXPIRED]);
  });

  it('D2: EXPIRE sobre una viva que no vence responde NOT_DUE', () => {
    const d = decide(expireCmd(), live(), { now: at(1799) });
    expect(summary(d)).toEqual(['REJECTED', 'NOT_DUE', 'NONE', 'ACTIVE', 0, 0, null]);
  });

  it('D2: EXPIRE sobre un final o sin fila responde NOT_APPLICABLE', () => {
    for (const row of [closedRow('SOLD'), closedRow('EXPIRED'), rejectedRow(), null]) {
      const d = decide(expireCmd(), row, { now: at(5000) });
      expect([d.outcome, d.rejectReason, d.write, d.fact]).toEqual([
        'REJECTED',
        'NOT_APPLICABLE',
        'NONE',
        null,
      ]);
    }
  });
}

function sellCases(): void {
  it('D2: SELL sobre ACTIVE o FROZEN pasa a SOLD y descuenta físico y reservado', () => {
    for (const row of [live(), frozen()]) {
      const expected = ['APPLIED', null, 'UPDATE', 'SOLD', -1, -1, RESERVATION_SOLD];
      expect(summary(decide(sellCmd(), row))).toEqual(expected);
    }
  });

  it('D2: SELL sobre SOLD no cambia nada y no publica', () => {
    const d = decide(sellCmd(), closedRow('SOLD'));
    expect(summary(d)).toEqual(['REJECTED', 'NOT_APPLICABLE', 'NONE', 'SOLD', 0, 0, null]);
  });
}

function sellRejectedCases(): void {
  it('D2: SELL sobre RELEASED, EXPIRED o REJECTED publica la venta rechazada', () => {
    for (const row of [closedRow('RELEASED'), closedRow('EXPIRED'), rejectedRow()]) {
      const d = decide(sellCmd(), row);
      expect([d.outcome, d.rejectReason, d.write, d.fact]).toEqual([
        'REJECTED',
        'NOT_APPLICABLE',
        'NONE',
        RESERVATION_SALE_REJECTED,
      ]);
    }
  });

  it('D2: SELL sin fila no cambia nada y no publica', () => {
    const d = decide(sellCmd(), null);
    expect(summary(d)).toEqual(['REJECTED', 'NOT_APPLICABLE', 'NONE', null, 0, 0, null]);
  });
}

function sellPreClosedCases(): void {
  it('un SELL sobre un cierre previo no publica', () => {
    const preClosed = StockReservation.preClosed(ids.reservationId, ids.variantId, NOW);
    const d = decide(sellCmd(), preClosed);
    expect([d.outcome, d.rejectReason, d.write, d.fact]).toEqual([
      'REJECTED',
      'NOT_APPLICABLE',
      'NONE',
      null,
    ]);
  });
}

function extraCases(): void {
  it('RESERVE fija el vencimiento con el TTL de settings', () => {
    const settings = { ttlSeconds: 6 };
    const state = { reservation: null, lineHeld: false, level: level(5) };
    const d = ReservationPolicy.decide(reserveCmd(), state, NOW, settings);
    expect(d.reservation?.expiresAt).toEqual(at(6));
  });
}

function expiryCases(): void {
  it('SELL vende una ACTIVE vencida', () => {
    const d = decide(sellCmd(), live(), { now: at(99999) });
    expect([d.outcome, d.reservation?.status, d.fact]).toEqual([
      'APPLIED',
      'SOLD',
      RESERVATION_SOLD,
    ]);
  });

  it('EXPIRE de una FROZEN no vence a ninguna hora: no tiene plazo', () => {
    const row = frozen();
    for (const seconds of [899, 1800, 7 * 86400]) {
      const d = decide(expireCmd(), row, { now: at(seconds) });
      expect([d.rejectReason, d.write, d.reservation?.status]).toEqual([
        'NOT_DUE',
        'NONE',
        'FROZEN',
      ]);
    }
  });
}

function rowUnitsCases(): void {
  it('RELEASE, EXPIRE y SELL usan las unidades de la fila', () => {
    const commands = [releaseCmd(2), expireCmd(2), sellCmd(2)];
    for (const command of commands) {
      expect(decide(command, live(), { now: at(2000) }).reservedDelta).toBe(-1);
    }
  });

  it('la política no muta la fila que recibe', () => {
    const row = live();
    const d = decide(releaseCmd(), row);
    expect([row.status, row.resolvedAt, d.reservation === row]).toEqual(['ACTIVE', null, false]);
  });
}

describe('ReservationPolicy.decide: RESERVE', reserveCases);
describe('ReservationPolicy.decide: RELEASE', releaseCases);
describe('ReservationPolicy.decide: RELEASE sobre un final', releaseFinalCases);
describe('ReservationPolicy.decide: EXPIRE', expireCases);
describe('ReservationPolicy.decide: SELL', sellCases);
describe('ReservationPolicy.decide: SELL rechazada', sellRejectedCases);
describe('ReservationPolicy.decide: SELL sobre un cierre previo', sellPreClosedCases);
describe('ReservationPolicy.decide: casos adicionales', extraCases);
describe('ReservationPolicy.decide: vencimientos y unidades', expiryCases);
describe('ReservationPolicy.decide: unidades de la fila', rowUnitsCases);
