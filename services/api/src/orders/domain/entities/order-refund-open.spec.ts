import {
  at,
  orderIn,
  pulled,
  refundOf,
  STAFF_ID,
  type LineSpec,
  type OrderOptions,
} from '../../testing/order-builders.js';
import type { Order } from './order.entity.js';
import type { OpenRefundInput, RefundLineInput } from './order-refund-open.js';

const BOSS_ID = '55555555-5555-4555-8555-555555555555';
const NOW = at(60);

// Un pedido `PAID` a domicilio con la dirección puesta; cada prueba elige sus líneas y su paso.
const paid = (lines: LineSpec[], options: OrderOptions = {}): Order =>
  orderIn('PAID', lines, { paid: true, deliveryAddress: 'Calle Sucre 123', ...options });

// Dos líneas de 1 par: Bs 280,00 y Bs 200,00.
const twoPairs = (options: OrderOptions = {}): Order =>
  paid(
    [
      { status: 'SOLD', priceCents: 28000 },
      { status: 'SOLD', priceCents: 20000 },
    ],
    options
  );

const delivered: OrderOptions = {
  ...{ deliveryStatus: 'DELIVERED' as const, preparedAt: at(10), preparedBy: STAFF_ID },
  ...{ sentAt: at(20), sentBy: STAFF_ID, deliveredAt: at(30), deliveredBy: STAFF_ID },
};

const line = (lineNo: number, units = 1, restock = false): RefundLineInput => ({
  lineNo,
  units,
  restock,
});

const pairs = (lines: RefundLineInput[], no = 1, note: string | null = null): OpenRefundInput => ({
  no,
  kind: 'PAIRS',
  lines,
  note,
});

const extra = (amountCents: number | null, note: string | null, no = 1): OpenRefundInput => ({
  no,
  kind: 'EXTRA',
  amountCents,
  note,
});

const open = (order: Order, input: OpenRefundInput, by = STAFF_ID) =>
  order.openRefund(input, by, NOW);

function pairOutCases(): void {
  it('OR «Paid two, one goes out»: PAIRS DUE de 20000, sigue por preparar con un par', () => {
    const order = twoPairs();

    expect(open(order, pairs([line(2)]))).toEqual({ result: 'DONE', fields: [] });
    expect(order.refunds).toEqual([
      expect.objectContaining({ no: 1, kind: 'PAIRS', status: 'DUE', amountCents: 20000 }),
    ]);
    expect(order.refunds[0]).toMatchObject({
      openedAt: NOW,
      openedBy: STAFF_ID,
      afterDelivery: false,
    });
    expect([order.deliveryStatus, order.status]).toEqual(['PENDING', 'PAID']);
    expect(pulled(order)).toEqual([]);
  });

  it('OR «One of two equal pairs»: 1 de 2 pares de Bs 150,00 es 15000 y queda 1 en la línea', () => {
    const order = paid([{ status: 'SOLD', units: 2, priceCents: 15000 }]);

    expect(open(order, pairs([line(1)])).result).toBe('DONE');
    expect(order.refunds[0]?.amountCents).toBe(15000);
    expect(order.refunds[0]?.lines).toEqual([{ lineNo: 1, units: 1, restock: false }]);
  });
}

function afterDeliveryCases(): void {
  it('OR «Returned after delivery»: el único par de un DELIVERED, sigue DELIVERED', () => {
    const order = paid([{ status: 'SOLD', priceCents: 28000 }], delivered);

    expect(open(order, pairs([line(1)])).result).toBe('DONE');
    expect(order.deliveryStatus).toBe('DELIVERED');
    expect(order.refunds[0]).toMatchObject({
      kind: 'PAIRS',
      amountCents: 28000,
      afterDelivery: true,
    });
  });

  it('OR «On the road»: un pedido SENT da CONFLICT y nada cambia', () => {
    const order = twoPairs({ deliveryStatus: 'SENT', preparedAt: at(10), sentAt: at(20) });
    const before = order.snapshot();

    expect(open(order, pairs([line(2)]))).toEqual({ result: 'CONFLICT', fields: [] });
    expect(order.snapshot()).toEqual(before);
  });

  it('un pedido cerrado con devolución tampoco aparta pares: CONFLICT', () => {
    const order = twoPairs({ deliveryStatus: 'RETURNED', returnedAt: at(20), returnedLines: [] });

    expect(open(order, pairs([line(2)])).result).toBe('CONFLICT');
  });
}

function invalidPairsCases(): void {
  it('OR «Same pair twice»: la línea 1 ya está apartada y llega otra por la línea 1', () => {
    const lines = [{ lineNo: 1, units: 1, restock: false }];
    const order = twoPairs({ refunds: [refundOf({ kind: 'PAIRS', note: null, lines })] });

    expect(open(order, pairs([line(1)], 2))).toEqual({ result: 'INVALID', fields: ['lines'] });
  });

  it('OR «Invalid pairs»: vacía, una línea que no existe, repetida o con 0 unidades', () => {
    const order = paid(['SOLD', 'SOLD', 'SOLD']);
    const before = order.snapshot();
    const invalid: RefundLineInput[][] = [[], [line(4)], [line(1), line(1)], [line(1, 0)]];
    invalid.push([{ lineNo: 1 }], [line(1, 1.5)]);

    for (const lines of invalid) {
      expect(open(order, pairs(lines))).toEqual({ result: 'INVALID', fields: ['lines'] });
    }
    expect(order.snapshot()).toEqual(before);
  });
}

function keepOnePairCases(): void {
  it('OR «Nothing left to send»: apartar los dos pares de un pedido por preparar es INVALID', () => {
    const order = twoPairs();
    const before = order.snapshot();

    expect(open(order, pairs([line(1), line(2)]))).toEqual({
      result: 'INVALID',
      fields: ['lines'],
    });
    expect([order.snapshot(), order.pullLog()]).toEqual([before, []]);
  });
}

function packageClosedCases(): void {
  it('OR «The package was already closed»: PREPARED vuelve a PENDING y anota la devolución y la vuelta', () => {
    const order = twoPairs({
      deliveryStatus: 'PREPARED',
      preparedAt: at(10),
      preparedBy: STAFF_ID,
    });

    expect(open(order, pairs([line(2)])).result).toBe('DONE');
    expect([order.deliveryStatus, order.preparedAt, order.preparedBy]).toEqual([
      'PENDING',
      null,
      null,
    ]);
    expect(order.pullLog()).toEqual([
      { kind: 'REFUND_DUE', detail: 'PAIRS 20000', by: STAFF_ID, at: NOW },
      { kind: 'STEP_BACK', detail: 'PREPARED', by: STAFF_ID, at: NOW },
    ]);
  });
}

function problemCases(): void {
  it('OR «With an open problem»: la devolución se abre y el problema sigue abierto', () => {
    const problem = { problemKind: 'PAIR_MISSING' as const, problemAt: at(5), problemBy: STAFF_ID };
    const order = twoPairs(problem);

    expect(open(order, pairs([line(2)])).result).toBe('DONE');
    expect([order.problemKind, order.problemAt]).toEqual(['PAIR_MISSING', at(5)]);
  });

  it('un pedido entregado puede quedarse sin pares: no hay nada más que enviar', () => {
    const order = twoPairs(delivered);

    expect(open(order, pairs([line(1), line(2)])).result).toBe('DONE');
    expect(order.refunds[0]?.amountCents).toBe(48000);
  });
}

function twiceCases(): void {
  it('OR «The answer was lost»: la misma petición dos veces deja una sola devolución por 1 par', () => {
    const order = paid([{ status: 'SOLD', units: 3 }]);
    open(order, pairs([line(1, 1, true)], 1, 'No aparece'));
    order.pullEvents();
    order.pullLog();

    expect(open(order, pairs([line(1, 1, true)], 1, ' No  aparece '))).toEqual({
      result: 'SAME',
      fields: [],
    });
    expect(order.refunds).toHaveLength(1);
    expect([order.pullEvents(), order.pullLog()]).toEqual([[], []]);
  });

  it('las mismas líneas en otro orden también son SAME', () => {
    const order = paid(['SOLD', 'SOLD', 'SOLD']);
    open(order, pairs([line(1), line(3, 1, true)]));

    expect(open(order, pairs([line(3, 1, true), line(1)])).result).toBe('SAME');
  });
}

function twoPeopleCases(): void {
  it('OR «Two people at once»: el mismo número por otra persona es REFUND_CONFLICT', () => {
    const order = twoPairs();
    open(order, pairs([line(2)]));

    expect(open(order, pairs([line(2)]), BOSS_ID)).toEqual({
      result: 'REFUND_CONFLICT',
      fields: [],
    });
    expect(order.refunds).toHaveLength(1);
  });

  it('el mismo número con otros datos, o un número que se salta, es REFUND_CONFLICT', () => {
    const order = twoPairs();
    open(order, pairs([line(2)]));

    expect(open(order, pairs([line(2, 1, true)])).result).toBe('REFUND_CONFLICT');
    expect(open(order, extra(5000, 'Otro', 3)).result).toBe('REFUND_CONFLICT');
    expect(open(order, extra(5000, 'Otro', 2)).result).toBe('DONE');
  });
}

function voidedRetryCases(): void {
  it('OR «Retry after it was voided»: la misma petición sobre la VOID es SAME y no abre otra', () => {
    const lines = [{ lineNo: 1, units: 1, restock: false }];
    const gone = refundOf({ kind: 'PAIRS', status: 'VOID', amountCents: 28000, note: null, lines });
    const order = twoPairs({
      refunds: [{ ...gone, voidNote: 'Apareció', voidedAt: at(50), voidedBy: BOSS_ID }],
    });

    expect(open(order, pairs([line(1)])).result).toBe('SAME');
    expect(order.refunds.map((refund) => refund.status)).toEqual(['VOID']);
  });
}

function extraCases(): void {
  it('OR «Paid twice»: EXTRA DUE de 28000 con su nota y el pedido conserva sus pares', () => {
    const order = paid([{ status: 'SOLD', priceCents: 28000 }], delivered);

    expect(open(order, extra(28000, 'Pagó dos veces')).result).toBe('DONE');
    expect(order.refunds[0]).toMatchObject({ kind: 'EXTRA', status: 'DUE', amountCents: 28000 });
    expect([order.refunds[0]?.note, order.refunds[0]?.lines]).toEqual(['Pagó dos veces', []]);
  });

  it('OR «Missing data»: sin nota y con monto 0 es INVALID en amountCents y en note', () => {
    const order = twoPairs();

    expect(open(order, extra(0, null))).toEqual({
      result: 'INVALID',
      fields: ['amountCents', 'note'],
    });
    expect(open(order, extra(2_000_001, 'x')).fields).toEqual(['amountCents']);
    expect(open(order, extra(15.5, 'x')).fields).toEqual(['amountCents']);
    expect(open(order, extra(2_000_000, 'a'.repeat(301))).fields).toEqual(['note']);
    expect(order.refunds).toEqual([]);
  });
}

function extraStatusCases(): void {
  it('OR «Not paid yet»: en un pedido RESERVED es CONFLICT', () => {
    const order = orderIn('RESERVED', ['ACTIVE']);

    expect(open(order, extra(10000, 'x')).result).toBe('CONFLICT');
    expect(open(order, pairs([line(1)])).result).toBe('CONFLICT');
  });

  it('OR «Closed order without a payment»: un CANCELLED sin pago es CONFLICT aunque falten datos', () => {
    const order = orderIn('CANCELLED', ['RELEASED']);

    expect(open(order, extra(0, null))).toEqual({ result: 'CONFLICT', fields: [] });
  });
}

function secondPaymentCases(): void {
  it('OR «Second payment on a cancelled order»: EXTRA DUE de 28000 y la UNUSED sigue DONE', () => {
    const unused = refundOf({
      ...{ kind: 'UNUSED' as const, status: 'DONE' as const, amountCents: 28000, note: null },
      ...{
        returnedCents: 28000,
        method: 'QR' as const,
        doneAt: at(30),
        doneBy: STAFF_ID,
        lastKey: 'k',
      },
    });
    const order = orderIn('CANCELLED', [{ status: 'RELEASED', priceCents: 28000 }], {
      ...{ paid: true, refunds: [unused] },
    });

    expect(open(order, extra(28000, 'Pagó otra vez', 2)).result).toBe('DONE');
    expect(order.refunds.map(({ kind, status }) => `${kind}:${status}`)).toEqual([
      'UNUSED:DONE',
      'EXTRA:DUE',
    ]);
  });
}

function cancelledPairsCases(): void {
  it('una PAIRS en un pedido cancelado con pago es CONFLICT: ya no tiene pares que enviar', () => {
    const order = orderIn('CANCELLED', ['RELEASED'], { paid: true });

    expect(open(order, pairs([line(1)])).result).toBe('CONFLICT');
  });
}

function eventCases(): void {
  it('OR «Good pair back on sale» (dominio): order.pairs_returned con solo las líneas de restock', () => {
    const order = paid([{ status: 'SOLD', units: 2 }, 'SOLD'], delivered);

    open(order, pairs([line(1, 2, true), line(2)]));

    expect(pulled(order)).toEqual([
      expect.objectContaining({
        ...{ type: 'order.pairs_returned', refundNo: 1, returnedBy: STAFF_ID },
        lines: [{ lineNo: 1, variantId: 'variant-1', units: 2 }],
      }),
    ]);
  });

  it('OR «Damaged pair» (dominio): sin restock no se publica el evento', () => {
    const order = paid(['SOLD'], delivered);

    open(order, pairs([line(1)]));

    expect(pulled(order)).toEqual([]);
  });
}

function personalDataCases(): void {
  it('OR «Public answers and events» (dominio): el evento no lleva la nota ni datos personales', () => {
    const order = paid(['SOLD'], {
      ...delivered,
      recipientName: 'Luis Rojas',
      warehouseNote: 'nota',
    });

    open(order, pairs([line(1, 1, true)], 1, 'Vino con la caja rota'));

    const [event] = pulled(order);
    expect(Object.keys(event).sort()).toEqual([
      'attempt',
      'customerId',
      'lines',
      'number',
      'orderId',
      'refundNo',
      'returnedBy',
      'status',
      'type',
    ]);
    expect(JSON.stringify(event)).not.toMatch(/caja rota|Luis|Calle Sucre|PAIRS/);
  });
}

describe('openRefundChange, apartar pares', () => {
  pairOutCases();
  afterDeliveryCases();
  invalidPairsCases();
  keepOnePairCases();
  packageClosedCases();
  problemCases();
});

describe('openRefundChange, repetido y otro motivo', () => {
  twiceCases();
  twoPeopleCases();
  voidedRetryCases();
  extraCases();
  extraStatusCases();
  secondPaymentCases();
  cancelledPairsCases();
});

describe('openRefundChange, el evento', () => {
  eventCases();
  personalDataCases();
});
