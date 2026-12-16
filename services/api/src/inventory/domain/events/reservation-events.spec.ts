import {
  RESERVATION_ACTIVATED,
  RESERVATION_EXPIRED,
  RESERVATION_RELEASED,
  RESERVATION_REJECTED,
  RESERVATION_SALE_REJECTED,
  RESERVATION_SOLD,
  ReservationActivated,
  ReservationExpired,
  ReservationRejected,
  ReservationReleased,
  ReservationSaleRejected,
  ReservationSold,
  type ReservationEvent,
  type ReservationEventInput,
  type ReservationEventPayload,
} from './reservation-events.js';

const NOW = new Date('2026-11-10T10:00:00Z');
const input: ReservationEventInput = {
  reservationId: '11111111-1111-4111-8111-111111111111',
  holderRef: 'order-1',
  lineNo: 2,
  variantId: '22222222-2222-4222-8222-222222222222',
  units: 3,
  status: 'ACTIVE',
};

const PAYLOAD_KEYS: (keyof ReservationEventPayload)[] = [
  'availableAfter',
  'holderRef',
  'lineNo',
  'occurredAt',
  'reason',
  'reservationId',
  'status',
  'units',
  'variantId',
];

const all = (): [string, ReservationEvent][] => [
  [RESERVATION_ACTIVATED, ReservationActivated.of(input, 7, NOW)],
  [RESERVATION_REJECTED, ReservationRejected.of(input, 7, NOW, 'INSUFFICIENT_STOCK')],
  [RESERVATION_RELEASED, ReservationReleased.of(input, 7, NOW)],
  [RESERVATION_EXPIRED, ReservationExpired.of(input, 7, NOW)],
  [RESERVATION_SOLD, ReservationSold.of(input, 7, NOW)],
  [RESERVATION_SALE_REJECTED, ReservationSaleRejected.of(input, 7, NOW, 'PROCESSING_FAILED')],
];

describe('eventos de reserva', () => {
  it('toPayload tiene exactamente las claves de ReservationEventPayload', () => {
    for (const [, event] of all()) {
      expect(Object.keys(event.toPayload()).sort()).toEqual(PAYLOAD_KEYS);
    }
  });

  it('type es la constante y aggregateId, el id de la reserva', () => {
    for (const [type, event] of all()) {
      expect([event.type, event.aggregateId]).toEqual([type, input.reservationId]);
    }
  });

  it('el payload conserva la entrada, el disponible, el motivo y la hora', () => {
    const payload = ReservationRejected.of(input, 4, NOW, 'LINE_ALREADY_HELD').toPayload();
    expect(payload).toMatchObject({ ...input, availableAfter: 4, reason: 'LINE_ALREADY_HELD' });
    expect(payload.occurredAt).toBe(NOW.toISOString());
    expect(ReservationActivated.of(input, 4, NOW).toPayload().reason).toBeNull();
  });
});
