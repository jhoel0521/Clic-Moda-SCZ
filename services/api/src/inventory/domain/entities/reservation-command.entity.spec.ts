import { IllegalCommandTransitionError } from '../errors/inventory.errors.js';
import { expireKey } from '../value-objects/expire-key.js';
import { MovementId, ReservationId, VariantId } from '../value-objects/ids.vo.js';
import { HolderRef } from '../value-objects/reservation-values.js';
import { ReservationCommand } from './reservation-command.entity.js';

const NOW = new Date('2026-11-10T10:00:00Z');
const DUE = new Date(1767225600000);

const target = (
  units = 2
): { reservationId: ReservationId; variantId: VariantId; units: number } => ({
  reservationId: ReservationId.generate(),
  variantId: VariantId.generate(),
  units,
});

const reserve = (units = 2): ReservationCommand =>
  ReservationCommand.reserve({ ...target(units), holderRef: HolderRef.of('o-1'), lineNo: 3 }, NOW);

const sell = (): ReservationCommand =>
  ReservationCommand.sell({ ...target(), orderNumber: 'P-100', confirmedBy: 'u-9' }, NOW);

const four = (
  t = target()
): Record<'reserve' | 'release' | 'expire' | 'sell', ReservationCommand> => ({
  reserve: ReservationCommand.reserve({ ...t, holderRef: HolderRef.of('o-1'), lineNo: 3 }, NOW),
  release: ReservationCommand.release(t, NOW),
  expire: ReservationCommand.expire({ ...t, dueAt: DUE, generation: 2 }, NOW),
  sell: ReservationCommand.sell({ ...t, orderNumber: 'P-100', confirmedBy: 'u-9' }, NOW),
});

describe('ReservationCommand: claves', () => {
  it('SCQ «Key shapes»: las cuatro formas de clave', () => {
    const t = target();
    const id = t.reservationId.value;
    const keys = Object.values(four(t)).map((command) => command.idempotencyKey.value);
    expect(keys).toEqual([`RESERVE:${id}`, `RELEASE:${id}`, expireKey(id, DUE, 2), `SELL:${id}`]);
  });
});

describe('ReservationCommand: motivos, operadores y estado inicial', () => {
  it('cada tipo lleva su motivo y su operador exactos', () => {
    const all = four();
    const rows = [
      [all.reserve, 'Reserva', 'system:orders'],
      [all.release, 'Liberación de reserva', 'system:orders'],
      [all.expire, 'Vencimiento de reserva', 'system:sweeper'],
      [all.sell, 'Venta pedido P-100', 'u-9'],
    ] as const;
    for (const [command, reason, operator] of rows) {
      expect([command.reason.value, command.operator.value]).toEqual([reason, operator]);
    }
  });

  it('nacen PENDING, con 0 intentos y disponibles desde la aceptación', () => {
    const command = reserve(4);
    expect([command.status, command.attempts, command.seq, command.units.units]).toEqual([
      'PENDING',
      0,
      null,
      4,
    ]);
    expect([command.availableAt, command.acceptedAt, command.resolvedAt]).toEqual([NOW, NOW, null]);
  });
});

describe('ReservationCommand: titular, línea y tipo', () => {
  it('holderRef y lineNo no son nulos solo en reserve', () => {
    const all = four();
    expect([all.reserve.holderRef?.value, all.reserve.lineNo]).toEqual(['o-1', 3]);
    for (const command of [all.release, all.expire, all.sell]) {
      expect([command.holderRef, command.lineNo]).toEqual([null, null]);
    }
  });

  it('typeCode es nulo en reserve, release y expire y SALE en sell', () => {
    const all = four();
    for (const command of [all.reserve, all.release, all.expire]) {
      expect(command.typeCode).toBeNull();
    }
    expect(all.sell.typeCode?.value).toBe('SALE');
  });
});

describe('ReservationCommand: huella y estados', () => {
  it('la misma entrada da el mismo requestHash y otras unidades dan otro', () => {
    const t = target(2);
    const a = ReservationCommand.release(t, NOW);
    const b = ReservationCommand.release(t, new Date(NOW.getTime() + 5000));
    const c = ReservationCommand.release({ ...t, units: 3 }, NOW);
    expect(a.requestHash).toBe(b.requestHash);
    expect(a.requestHash).not.toBe(c.requestHash);
    expect(a.requestHash).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('ReservationCommand: estados', () => {
  it('apply desde REJECTED lanza IllegalCommandTransitionError', () => {
    const command = reserve();
    command.reject('INSUFFICIENT_STOCK', NOW);
    expect(() => command.apply(null, NOW)).toThrow(IllegalCommandTransitionError);
  });

  it('apply fija el movimiento (o ninguno) y resuelve; scheduleRetry sigue PENDING', () => {
    const command = sell();
    command.scheduleRetry(1, new Date(NOW.getTime() + 500));
    expect([command.status, command.attempts]).toEqual(['PENDING', 1]);
    const movementId = MovementId.generate();
    command.apply(movementId, NOW);
    expect([command.status, command.movementId, command.resolvedAt]).toEqual([
      'APPLIED',
      movementId,
      NOW,
    ]);
  });
});
