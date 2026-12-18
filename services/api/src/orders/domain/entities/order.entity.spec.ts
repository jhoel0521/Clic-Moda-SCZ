import { at, orderIn, refundOf, STAFF_ID } from '../../testing/order-builders.js';
import { Ref } from '../value-objects/ref.vo.js';
import type { LineStatus } from '../value-objects/order-values.js';
import { OrderLinkCode } from '../value-objects/order-link-code.vo.js';
import { Order, type PlaceOrderInput } from './order.entity.js';
import { OrderLine } from './order-line.js';

const NOW = new Date('2026-12-02T10:00:00Z');
const ORDER_ID = '11111111-1111-4111-8111-111111111111';
const CUSTOMER_ID = '22222222-2222-4222-8222-222222222222';

const lineInput = (lineNo: number, units: number, priceCents: number) => ({
  lineNo,
  variantId: `variant-${lineNo}`,
  sku: `SKU-${lineNo}`,
  units,
  priceCents,
  reservationId: `reservation-${lineNo}`,
});

function input(overrides: Partial<PlaceOrderInput> = {}): PlaceOrderInput {
  return {
    id: ORDER_ID,
    customerId: CUSTOMER_ID,
    source: 'STAFF',
    deliveryMode: 'DELIVERY',
    ref: Ref.of('live-nov'),
    recipientName: 'Ana',
    cartCode: null,
    linkCode: OrderLinkCode.generate(),
    createdBy: 'staff-1',
    lines: [lineInput(1, 2, 15000), lineInput(2, 1, 9000)],
    ...overrides,
  };
}

describe('Order.place', () => {
  it('crea un pedido apartando, intento 1, con sus líneas numeradas y solicitadas', () => {
    const order = Order.place(input(), NOW);

    expect([order.status, order.attempt, order.statusSince]).toEqual(['RESERVING', 1, NOW]);
    expect(order.lines.map((line) => [line.lineNo, line.status])).toEqual([
      [1, 'REQUESTED'],
      [2, 'REQUESTED'],
    ]);
    expect(order.number).toBeNull();
  });

  it('cada línea lleva su propia reserva y el total suma unidades por precio', () => {
    const order = Order.place(input(), NOW);

    expect(new Set(order.lines.map((line) => line.reservationId)).size).toBe(2);
    expect(order.totalCents).toBe(2 * 15000 + 9000);
  });
});

describe('Order.place: origen y estado inicial', () => {
  it('un pedido del agente no tiene quien lo creó', () => {
    const order = Order.place(input({ source: 'AGENT', createdBy: null }), NOW);

    expect([order.source, order.createdBy]).toEqual(['AGENT', null]);
  });

  it('sin pago, sin motivos y sin código de carrito al nacer', () => {
    const order = Order.place(input(), NOW);

    expect([order.paymentClaimedAt, order.paidAt, order.attentionReason, order.cartCode]).toEqual([
      null,
      null,
      null,
      null,
    ]);
  });
});

describe('Order, OD «New order»: sin datos de despacho al nacer', () => {
  it('por preparar, sin salida, cita, ciudad, seguimiento, notas, problema ni cierre', () => {
    const order = Order.place(input(), NOW);
    const nulls = [order.sentAt, order.sentBy, order.pickupAt, order.deliveryCity];
    const texts = [order.recipientPhone, order.tracking, order.warehouseNote, order.problemKind];
    const closing = [order.returnedAt, order.returnedBy, order.returnReason, order.returnedLines];

    expect(order.deliveryStatus).toBe('PENDING');
    expect([...nulls, ...texts, ...closing].every((value) => value === null)).toBe(true);
  });

  it('pullLog no entrega nada y una segunda llamada tampoco', () => {
    const order = Order.place(input(), NOW);

    expect([order.pullLog(), order.pullLog()]).toEqual([[], []]);
  });
});

describe('Order: devoluciones', () => {
  it('un pedido nuevo nace sin devoluciones', () => {
    expect(Order.place(input(), NOW).refunds).toEqual([]);
  });

  it('las devoluciones que entrega son copias: cambiarlas no cambia el pedido', () => {
    const lines = [{ lineNo: 1, units: 1, restock: false }];
    const order = orderIn('PAID', ['SOLD'], { refunds: [refundOf({ kind: 'PAIRS', lines })] });

    (order.refunds[0]?.lines[0] as { units: number }).units = 9;
    (order.snapshot().refunds[0] as { amountCents: number }).amountCents = 1;

    expect(order.refunds[0]).toMatchObject({ amountCents: 10000, lines });
    expect(Order.restore(order.snapshot()).refunds).toEqual(order.refunds);
  });
});

describe('Order: código de enlace', () => {
  it('un pedido nuevo lleva el código que recibió', () => {
    const linkCode = OrderLinkCode.generate();

    expect(Order.place(input({ linkCode }), NOW).linkCode.equals(linkCode)).toBe(true);
  });

  it('LK Code after paying: el código es el mismo al pagarse, prepararse y entregarse', () => {
    const linkCode = OrderLinkCode.generate();
    const order = orderIn('PAID', ['SOLD'], { deliveryMode: 'PICKUP', linkCode, paid: true });
    order.markPrepared(STAFF_ID, at(10));
    order.markDelivered(STAFF_ID, at(20));

    expect([order.deliveryStatus, order.linkCode.value]).toEqual(['DELIVERED', linkCode.value]);
  });
});

describe('Order.pullEvents', () => {
  it('entrega order.placed con las líneas y la lista release vacía', () => {
    const order = Order.place(input(), NOW);
    order.assignNumber(7);

    const [event, ...rest] = order.pullEvents();

    expect(rest).toEqual([]);
    expect(event.type).toBe('order.placed');
    expect(event.toPayload()).toEqual({
      orderId: ORDER_ID,
      number: 7,
      customerId: CUSTOMER_ID,
      attempt: 1,
      status: 'RESERVING',
      lines: [
        { reservationId: 'reservation-1', lineNo: 1, variantId: 'variant-1', units: 2 },
        { reservationId: 'reservation-2', lineNo: 2, variantId: 'variant-2', units: 1 },
      ],
      release: [],
    });
  });
});

describe('Order.pullEvents: la lista de pendientes', () => {
  it('otra llamada da una lista vacía', () => {
    const order = Order.place(input(), NOW);
    order.assignNumber(7);
    order.pullEvents();

    expect(order.pullEvents()).toEqual([]);
  });

  it('sin número no se pueden armar los eventos', () => {
    expect(() => Order.place(input(), NOW).pullEvents()).toThrow();
  });

  it('un pedido restaurado no trae eventos pendientes', () => {
    const order = Order.place(input(), NOW);

    expect(Order.restore(order.snapshot()).pullEvents()).toEqual([]);
  });

  it('el estado guardado es una copia: cambiarla no cambia el pedido', () => {
    const order = Order.place(input(), NOW);
    order.snapshot().lines[0].advanceTo('SOLD');

    expect(order.lines[0].status).toBe('REQUESTED');
  });
});

const lineAt = (status: LineStatus): OrderLine => {
  const line = OrderLine.request(lineInput(1, 1, 100));
  if (status !== 'REQUESTED') line.advanceTo(status);
  return line;
};

describe('OrderLine.advanceTo: solo avanza', () => {
  it.each(['ACTIVE', 'RELEASED', 'EXPIRED', 'REJECTED', 'SOLD'] as const)(
    'desde REQUESTED puede saltar a %s',
    (to) => {
      expect(lineAt('REQUESTED').advanceTo(to)).toBe(true);
    }
  );
});

describe('OrderLine.advanceTo: desde ACTIVE y los finales', () => {
  it.each(['RELEASED', 'EXPIRED', 'REJECTED', 'SOLD'] as const)(
    'desde ACTIVE avanza a %s',
    (to) => {
      expect(lineAt('ACTIVE').advanceTo(to)).toBe(true);
    }
  );

  it.each([
    ['ACTIVE', 'REQUESTED'],
    ['ACTIVE', 'ACTIVE'],
    ['RELEASED', 'ACTIVE'],
    ['EXPIRED', 'RELEASED'],
    ['REJECTED', 'EXPIRED'],
  ] as const)('desde %s no avanza a %s', (from, to) => {
    const line = lineAt(from);

    expect(line.advanceTo(to)).toBe(false);
    expect(line.status).toBe(from);
  });

  it.each(['RELEASED', 'EXPIRED', 'REJECTED'] as const)('a SOLD se llega desde %s', (from) => {
    const line = lineAt(from);

    expect(line.advanceTo('SOLD', 'sold-reservation')).toBe(true);
    expect([line.status, line.reservationId]).toEqual(['SOLD', 'sold-reservation']);
  });
});

describe('OrderLine: SOLD nunca retrocede', () => {
  it.each(['REQUESTED', 'ACTIVE', 'RELEASED', 'EXPIRED', 'REJECTED', 'SOLD'] as const)(
    'una línea vendida no pasa a %s',
    (to) => {
      const line = lineAt('SOLD');

      expect(line.advanceTo(to, 'otra')).toBe(false);
      expect([line.status, line.reservationId]).toEqual(['SOLD', 'reservation-1']);
    }
  );

  it('al rechazarse guarda el motivo, y al pasar a otro estado no queda ninguno', () => {
    const rejected = lineAt('ACTIVE');
    rejected.advanceTo('REJECTED', undefined, 'INSUFFICIENT_STOCK');

    expect(rejected.rejectReason).toBe('INSUFFICIENT_STOCK');
    expect(lineAt('REQUESTED').rejectReason).toBeNull();
  });

  it('restartWith deja la línea solicitada con una reserva nueva', () => {
    const line = lineAt('REJECTED');
    line.restartWith('reservation-9');

    expect([line.status, line.reservationId, line.rejectReason]).toEqual([
      'REQUESTED',
      'reservation-9',
      null,
    ]);
  });
});
