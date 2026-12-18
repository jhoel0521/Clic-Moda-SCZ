import {
  at,
  orderIn,
  pulled,
  refundOf,
  STAFF_ID,
  type OrderOptions,
} from '../../testing/order-builders.js';
import { DispatchText, NOTE_MAX } from '../value-objects/dispatch-text.vo.js';
import type { ReturnReason } from '../value-objects/order-values.js';
import type { Order } from './order.entity.js';
import type { OrderRefund } from './order-refund.js';

const OTHER_ID = '44444444-4444-4444-8444-444444444444';
const note = (raw: string): DispatchText => DispatchText.parse(raw, NOTE_MAX) as DispatchText;

// Un pedido `PAID` de dos líneas; cada prueba cambia lo que le importa.
const paid = (options: OrderOptions = {}): Order =>
  orderIn('PAID', ['SOLD', 'SOLD'], { deliveryMode: 'PICKUP', ...options });

const onTheRoad = (options: OrderOptions = {}): Order =>
  paid({
    deliveryMode: 'DELIVERY',
    deliveryAddress: 'Calle Sucre 123',
    deliveryStatus: 'SENT',
    preparedAt: at(10),
    preparedBy: STAFF_ID,
    sentAt: at(20),
    sentBy: OTHER_ID,
    tracking: 'TB-88123',
    ...options,
  });

const close = (order: Order, reason: ReturnReason, restockLines: number[], text?: string) =>
  order.returnOrder(
    { reason, note: text === undefined ? null : note(text), restockLines },
    STAFF_ID,
    at(60)
  );

function closeCases(): void {
  it('OD «Pair never found»: PENDING con PAIR_MISSING y sin pares queda RETURNED y sigue PAID', () => {
    const order = paid();

    expect(close(order, 'PAIR_MISSING', [])).toEqual({ result: 'DONE', fields: [] });
    expect([order.deliveryStatus, order.status]).toEqual(['RETURNED', 'PAID']);
    expect([order.returnedAt, order.returnedBy, order.returnReason]).toEqual([
      at(60),
      STAFF_ID,
      'PAIR_MISSING',
    ]);
    expect(order.returnedLines).toEqual([]);
  });

  it('guarda la nota limpia y los pares en orden de línea', () => {
    const order = paid();

    close(order, 'OTHER', [2, 1], '  se  mojó ');

    expect([order.returnNote, order.returnedLines]).toEqual(['se mojó', [1, 2]]);
  });
}

function closeFromRoadCases(): void {
  it('OD «Closed from the road»: conserva la salida y la guía, cierra el problema y lo anota', () => {
    const order = onTheRoad({
      problemKind: 'NOT_RECEIVED',
      problemAt: at(40),
      problemBy: OTHER_ID,
    });

    expect(close(order, 'NOT_DELIVERED', []).result).toBe('DONE');
    expect([order.deliveryStatus, order.sentAt, order.tracking]).toEqual([
      'RETURNED',
      at(20),
      'TB-88123',
    ]);
    expect([order.problemKind, order.problemNote, order.problemAt, order.problemBy]).toEqual([
      null,
      null,
      null,
      null,
    ]);
  });
}

function closeFromRoadLogCases(): void {
  it('anota «resuelto» y después el cierre, con el motivo y su nota', () => {
    const order = onTheRoad({
      problemKind: 'NOT_RECEIVED',
      problemAt: at(40),
      problemBy: OTHER_ID,
    });

    close(order, 'OTHER', [], 'no contesta');

    expect(order.pullLog()).toEqual([
      { kind: 'PROBLEM_SOLVED', detail: 'NOT_RECEIVED', by: STAFF_ID, at: at(60) },
      { kind: 'RETURNED', detail: 'OTHER: no contesta', by: STAFF_ID, at: at(60) },
      { kind: 'REFUND_DUE', detail: 'RETURN 20000', by: STAFF_ID, at: at(60) },
    ]);
  });
}

function closeLogCases(): void {
  it('sin problema abierto anota el cierre y después la devolución abierta', () => {
    const order = paid();

    close(order, 'CUSTOMER_DECLINED', []);

    expect(order.pullLog()).toEqual([
      { kind: 'RETURNED', detail: 'CUSTOMER_DECLINED', by: STAFF_ID, at: at(60) },
      { kind: 'REFUND_DUE', detail: 'RETURN 20000', by: STAFF_ID, at: at(60) },
    ]);
  });
}

function invalidCases(): void {
  it('OD «Closed on the road with pairs»: SENT con pares da INVALID en restockLines', () => {
    const order = onTheRoad();
    const before = order.snapshot();

    expect(close(order, 'PAIR_DAMAGED', [1])).toEqual({
      result: 'INVALID',
      fields: ['restockLines'],
    });
    expect(order.snapshot()).toEqual(before);
    expect([order.pullEvents(), order.pullLog()]).toEqual([[], []]);
  });

  it('OD «Invalid data»: «Otro» sin nota, una línea que no existe y una repetida', () => {
    const order = paid();

    expect(close(order, 'OTHER', [3])).toEqual({
      result: 'INVALID',
      fields: ['note', 'restockLines'],
    });
    expect(close(order, 'PAIR_DAMAGED', [1, 1]).fields).toEqual(['restockLines']);
    expect(order.deliveryStatus).toBe('PENDING');
  });
}

function twiceCases(): void {
  it('OD «Closed twice with other data»: otros pares dan CONFLICT y quedan los primeros', () => {
    const order = paid();
    close(order, 'PAIR_DAMAGED', []);

    expect(close(order, 'PAIR_DAMAGED', [1]).result).toBe('CONFLICT');
    expect(order.returnedLines).toEqual([]);
    expect(close(order, 'PAIR_MISSING', []).result).toBe('CONFLICT');
    expect(order.returnReason).toBe('PAIR_DAMAGED');
  });

  it('OD «Closed twice the same way»: igual motivo y líneas en otro orden, SAME sin otro evento', () => {
    const order = paid();
    close(order, 'OTHER', [1, 2], 'primera nota');
    order.pullEvents();
    order.pullLog();

    expect(close(order, 'OTHER', [2, 1], 'otra nota').result).toBe('SAME');
    expect([order.returnNote, order.returnedLines]).toEqual(['primera nota', [1, 2]]);
    expect([order.pullEvents(), order.pullLog()]).toEqual([[], []]);
  });
}

function refusedCases(): void {
  it('OD «Returned after delivery»: un pedido DELIVERED da CONFLICT', () => {
    const order = paid({ deliveryStatus: 'DELIVERED', deliveredAt: at(30), deliveredBy: OTHER_ID });

    expect(close(order, 'PAIR_DAMAGED', [1]).result).toBe('CONFLICT');
    expect(order.deliveryStatus).toBe('DELIVERED');
  });

  it('con el par en el showroom, vuelve hasta PREPARED y entonces se cierra marcándolo', () => {
    const order = paid({
      deliveryStatus: 'DELIVERED',
      preparedAt: at(10),
      preparedBy: STAFF_ID,
      deliveredAt: at(30),
      deliveredBy: OTHER_ID,
    });

    expect(order.stepBack('DELIVERED', at(30), STAFF_ID, at(40))).toBe('DONE');
    expect(close(order, 'PAIR_DAMAGED', [1]).result).toBe('DONE');
    expect(order.returnedLines).toEqual([1]);
  });

  it('un pedido que no está PAID da CONFLICT', () => {
    const order = orderIn('RESERVED', ['ACTIVE'], { deliveryMode: 'PICKUP' });

    expect(close(order, 'PAIR_MISSING', []).result).toBe('CONFLICT');
  });
}

function eventCases(): void {
  it('publica order.returned con quién lo cerró y los pares, con su variante y unidades', () => {
    const order = paid();

    close(order, 'PAIR_DAMAGED', [2]);

    expect(pulled(order)).toEqual([
      expect.objectContaining({
        type: 'order.returned',
        returnedBy: STAFF_ID,
        lines: [{ lineNo: 2, variantId: 'variant-2', units: 1 }],
      }),
    ]);
  });

  it('con restockLines vacía publica el evento con la lista vacía', () => {
    const order = paid();

    close(order, 'PAIR_MISSING', []);

    expect(pulled(order)).toEqual([expect.objectContaining({ lines: [] })]);
  });
}

function personalDataCases(): void {
  it('OD «The event carries no personal data»: ni dirección, ni ciudad, ni teléfono, ni notas', () => {
    const order = onTheRoad({
      ...{ recipientName: 'Luis Rojas', recipientPhone: '+59170000001' },
      ...{ warehouseNote: 'nota del almacén', deliveryCity: null },
    });

    close(order, 'OTHER', [], 'nota del cierre');

    const [event] = pulled(order);
    expect(Object.keys(event).sort()).toEqual([
      'attempt',
      'customerId',
      'lines',
      'number',
      'orderId',
      'returnedBy',
      'status',
      'type',
    ]);
    expect(JSON.stringify(event)).not.toMatch(/Calle Sucre|Luis|\+5917|TB-88123|nota del/);
  });
}

// Un pedido `PAID` por preparar de dos líneas: la 1 de `units` pares de Bs 280,00 y la 2 de 1 par de
// Bs 200,00, con las devoluciones dadas.
const withRefunds = (units: number, refunds: OrderRefund[]): Order =>
  orderIn(
    'PAID',
    [
      { status: 'SOLD', units, priceCents: 28000 },
      { status: 'SOLD', priceCents: 20000 },
    ],
    { deliveryMode: 'PICKUP', paid: true, refunds }
  );

const pairsOut = (lineNo: number, units: number) =>
  refundOf({ kind: 'PAIRS', note: null, lines: [{ lineNo, units, restock: false }] });

function refundCases(): void {
  it('OR «Closed order»: una RETURN DUE de 28000, abierta por Atención a la hora del cierre', () => {
    const order = orderIn('PAID', [{ status: 'SOLD', priceCents: 28000 }], { paid: true });

    expect(close(order, 'PAIR_MISSING', []).result).toBe('DONE');
    expect(order.refunds).toEqual([
      expect.objectContaining({ no: 1, kind: 'RETURN', status: 'DUE', amountCents: 28000 }),
    ]);
    expect([order.refunds[0]?.openedBy, order.refunds[0]?.openedAt]).toEqual([STAFF_ID, at(60)]);
  });

  it('OR «One pair was already taken out»: con el segundo par apartado, la del cierre es de 28000', () => {
    const order = withRefunds(1, [pairsOut(2, 1)]);

    close(order, 'PAIR_MISSING', []);

    expect(order.refunds.map(({ kind, amountCents }) => [kind, amountCents])).toEqual([
      ['PAIRS', 10000],
      ['RETURN', 28000],
    ]);
  });
}

function refundTwiceCases(): void {
  it('OR «Closed twice the same way»: el mismo cierre otra vez deja una sola RETURN', () => {
    const order = paid();
    close(order, 'PAIR_MISSING', [1]);

    expect(close(order, 'PAIR_MISSING', [1]).result).toBe('SAME');
    expect(order.refunds.filter((refund) => refund.kind === 'RETURN')).toHaveLength(1);
  });
}

function takenOutCases(): void {
  it('OD «One of the two pairs was already taken out»: el cierre con [1] devuelve el par que quedaba', () => {
    const order = withRefunds(2, [pairsOut(1, 1)]);

    expect(close(order, 'PAIR_DAMAGED', [1]).result).toBe('DONE');
    expect(pulled(order)[0]?.lines).toEqual([{ lineNo: 1, variantId: 'variant-1', units: 1 }]);
  });

  it('OD «Line already taken out»: la línea 2 apartada entera con [2] es INVALID y nada cambia', () => {
    const order = withRefunds(1, [pairsOut(2, 1)]);
    const before = order.snapshot();

    expect(close(order, 'PAIR_DAMAGED', [2])).toEqual({
      result: 'INVALID',
      fields: ['restockLines'],
    });
    expect(order.snapshot()).toEqual(before);
  });
}

function returnedEventCases(): void {
  it('OD «One of the two pairs was already taken out» (al inventario): order.returned lleva 1 unidad', () => {
    const order = withRefunds(2, [pairsOut(1, 1)]);

    close(order, 'PAIR_DAMAGED', [1]);

    expect(pulled(order)).toEqual([
      expect.objectContaining({
        type: 'order.returned',
        lines: [expect.objectContaining({ units: 1 })],
      }),
    ]);
  });

  it('una devolución VOID no aparta: la línea vuelve con sus 2 pares', () => {
    const order = withRefunds(2, [{ ...pairsOut(1, 1), status: 'VOID', voidNote: 'x' }]);

    close(order, 'PAIR_DAMAGED', [1]);

    expect(pulled(order)[0]?.lines).toEqual([{ lineNo: 1, variantId: 'variant-1', units: 2 }]);
  });
}

describe('returnChange, el dinero queda por devolver', () => {
  refundCases();
  refundTwiceCases();
  takenOutCases();
  returnedEventCases();
});

describe('returnChange, cerrar con devolución', () => {
  closeCases();
  closeFromRoadCases();
  closeFromRoadLogCases();
  closeLogCases();
});

describe('returnChange, repetido, rechazado y su evento', () => {
  invalidCases();
  twiceCases();
  refusedCases();
  eventCases();
  personalDataCases();
});
