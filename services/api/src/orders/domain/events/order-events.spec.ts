import {
  OrderAttentionRequired,
  OrderCancelled,
  OrderExpired,
  OrderPaid,
  OrderPairsReturned,
  OrderPaymentConfirmed,
  OrderPlaced,
  OrderRejected,
  OrderReserved,
  OrderReturned,
  type LineRef,
  type OrderEvent,
  type OrderEventFields,
  type ReservationRef,
} from './order-events.js';

const AT = new Date('2026-12-02T10:00:00Z');
const FIELDS: OrderEventFields = {
  orderId: '11111111-1111-4111-8111-111111111111',
  number: 7,
  customerId: '22222222-2222-4222-8222-222222222222',
  attempt: 1,
  status: 'RESERVING',
};
const RELEASE: ReservationRef[] = [
  { reservationId: '33333333-3333-4333-8333-333333333333', variantId: 'v1', units: 1 },
];
const LINES: LineRef[] = [{ ...RELEASE[0], lineNo: 1 }];
const RETURNED_LINE = { lineNo: 1, variantId: 'v1', units: 2 };
const BASE_KEYS = ['attempt', 'customerId', 'number', 'orderId', 'status'];

const CASES: [string, OrderEvent, string[]][] = [
  ['order.placed', new OrderPlaced(FIELDS, LINES, [], AT), ['lines', 'release']],
  ['order.reserved', new OrderReserved(FIELDS, AT), []],
  [
    'order.payment_confirmed',
    new OrderPaymentConfirmed(FIELDS, LINES, 'u1', AT),
    ['confirmedBy', 'lines'],
  ],
  ['order.paid', new OrderPaid(FIELDS, AT), []],
  ['order.cancelled', new OrderCancelled(FIELDS, RELEASE, AT), ['release']],
  ['order.rejected', new OrderRejected(FIELDS, RELEASE, AT), ['release']],
  ['order.expired', new OrderExpired(FIELDS, RELEASE, 'TTL', AT), ['reason', 'release']],
  [
    'order.attention_required',
    new OrderAttentionRequired(FIELDS, 'PAYMENT_TO_CONFIRM', AT),
    ['reason'],
  ],
  ['order.returned', new OrderReturned(FIELDS, 'u1', [RETURNED_LINE], AT), ['lines', 'returnedBy']],
  [
    'order.pairs_returned',
    new OrderPairsReturned(FIELDS, 2, 'u1', [RETURNED_LINE], AT),
    ['lines', 'refundNo', 'returnedBy'],
  ],
];

describe('eventos del pedido', () => {
  it.each(CASES)('%s lleva solo su lista blanca de claves', (type, event, extra) => {
    expect(event.type).toBe(type);
    expect(Object.keys(event.toPayload()).sort()).toEqual([...BASE_KEYS, ...extra].sort());
  });

  it.each(CASES)('%s no lleva teléfono ni nombre', (_type, event) => {
    const keys = Object.keys(event.toPayload());

    expect(keys).not.toContain('phone');
    expect(keys).not.toContain('name');
    expect(keys).not.toContain('recipientName');
  });

  it.each(CASES)('%s lleva el pedido como agregado y la hora', (_type, event) => {
    expect([event.aggregateId, event.occurredAt]).toEqual([FIELDS.orderId, AT]);
  });
});

describe('eventos del pedido: contenido', () => {
  it('order.paid no lleva release', () => {
    expect(new OrderPaid(FIELDS, AT).toPayload()).not.toHaveProperty('release');
  });

  it('order.placed lleva las líneas con su reserva y lineNo', () => {
    expect(new OrderPlaced(FIELDS, LINES, RELEASE, AT).toPayload()).toMatchObject({
      lines: LINES,
      release: RELEASE,
    });
  });

  it('el payload es una copia: cambiarlo no cambia el evento', () => {
    const event = new OrderPlaced(FIELDS, LINES, RELEASE, AT);
    event.toPayload().lines[0].units = 99;

    expect(event.toPayload().lines[0].units).toBe(1);
  });
});

describe('eventos del pedido: order.returned', () => {
  it('OD «The event carries no personal data»: solo lleva quién cierra y los pares', () => {
    const payload = new OrderReturned(FIELDS, 'u1', [RETURNED_LINE], AT).toPayload();

    expect(payload).toEqual({ ...FIELDS, returnedBy: 'u1', lines: [RETURNED_LINE] });
    for (const key of ['deliveryAddress', 'city', 'recipientPhone', 'note', 'tracking']) {
      expect(payload).not.toHaveProperty(key);
    }
  });

  it('el payload es una copia de sus líneas', () => {
    const event = new OrderReturned(FIELDS, 'u1', [RETURNED_LINE], AT);
    event.toPayload().lines[0].units = 99;

    expect(event.toPayload().lines[0].units).toBe(2);
  });
});

describe('eventos del pedido: order.pairs_returned', () => {
  it('OR «Given-back pairs return to stock once»: el número, quién la abrió y los pares, nada más', () => {
    const payload = new OrderPairsReturned(FIELDS, 2, 'u1', [RETURNED_LINE], AT).toPayload();

    expect(payload).toEqual({ ...FIELDS, refundNo: 2, returnedBy: 'u1', lines: [RETURNED_LINE] });
    for (const key of ['note', 'method', 'kind', 'amountCents', 'doneBy', 'voidedBy']) {
      expect(payload).not.toHaveProperty(key);
    }
  });

  it('el payload es una copia de sus líneas', () => {
    const event = new OrderPairsReturned(FIELDS, 2, 'u1', [RETURNED_LINE], AT);
    event.toPayload().lines[0].units = 99;

    expect(event.toPayload().lines[0].units).toBe(2);
  });
});
