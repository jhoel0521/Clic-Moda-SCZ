import {
  at,
  orderIn,
  pulled,
  refundOf,
  STAFF_ID,
  type OrderOptions,
} from '../../testing/order-builders.js';
import type { RefundMethod } from '../value-objects/refund-values.js';
import type { Order } from './order.entity.js';
import type { OrderRefund } from './order-refund.js';

const BOSS_ID = '55555555-5555-4555-8555-555555555555';
const KEY_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const KEY_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

// Un pedido `PAID` cerrado con devolución, con la `RETURN` 1 de 28000 por devolver.
const closed = (refund: Partial<OrderRefund> = {}, options: OrderOptions = {}): Order =>
  orderIn('PAID', [{ status: 'SOLD', priceCents: 28000 }], {
    ...{
      paid: true,
      deliveryStatus: 'RETURNED' as const,
      returnedAt: at(10),
      returnedBy: STAFF_ID,
    },
    ...{ returnReason: 'PAIR_MISSING' as const, returnedLines: [] },
    refunds: [refundOf({ kind: 'RETURN', amountCents: 28000, note: null, ...refund })],
    ...options,
  });

const settle = (
  order: Order,
  amountCents: number | null,
  method: RefundMethod | null,
  options: { note?: string | null; key?: string; by?: string; now?: Date; no?: number } = {}
) => {
  const { note = null, key = KEY_A, by = STAFF_ID, now = at(60), no = 1 } = options;
  return order.settleRefund(no, { amountCents, method, note, key }, by, now);
};

const reopen = (order: Order, seen: Date, by = STAFF_ID, now = at(90), no = 1) =>
  order.reopenRefund(no, seen, by, now);

const voidIt = (order: Order, note: string | null, key = KEY_A, no = 1, by = STAFF_ID) =>
  order.voidRefund(no, { note, key }, by, at(60));

const first = (order: Order): OrderRefund => order.refunds[0] as OrderRefund;

function registerCases(): void {
  it('OR «Whole amount by QR»: queda DONE con 28000, QR, su id, la hora y la key', () => {
    const order = closed();

    expect(settle(order, 28000, 'QR')).toEqual({ result: 'DONE', fields: [] });
    expect(first(order)).toMatchObject({
      ...{ status: 'DONE' as const, returnedCents: 28000, method: 'QR' as const, doneNote: null },
      ...{ doneAt: at(60), doneBy: STAFF_ID, lastKey: KEY_A },
    });
    expect(order.pullLog()).toEqual([
      { kind: 'REFUND_DONE', detail: 'QR 28000', by: STAFF_ID, at: at(60) },
    ]);
  });

  it('OR «She had paid less»: 25000 con su nota queda DONE y no queda nada por devolver', () => {
    const order = closed();

    expect(settle(order, 25000, 'QR', { note: 'Pagó 250 por la rebaja' }).result).toBe('DONE');
    expect([first(order).status, first(order).returnedCents]).toEqual(['DONE', 25000]);
    expect(order.pullLog()[0]?.detail).toBe('QR 25000: Pagó 250 por la rebaja');
  });
}

function registerInvalidCases(): void {
  it('OR «Less without a reason»: 25000 de 28000 sin nota es INVALID en note y sigue DUE', () => {
    const order = closed();

    expect(settle(order, 25000, 'QR')).toEqual({ result: 'INVALID', fields: ['note'] });
    expect(first(order).status).toBe('DUE');
  });

  it('OR «More than due»: 30000 de 28000 es INVALID en amountCents y sigue DUE', () => {
    const order = closed();

    expect(settle(order, 30000, 'QR')).toEqual({ result: 'INVALID', fields: ['amountCents'] });
    expect(first(order).status).toBe('DUE');
  });

  it('todo lo que falta sale junto: monto, nota y medio', () => {
    const order = closed();

    expect(settle(order, null, null).fields).toEqual(['amountCents', 'method']);
    expect(settle(order, 0, null).fields).toEqual(['amountCents', 'note', 'method']);
    expect(settle(order, 280.5, 'QR', { note: 'x' }).fields).toEqual(['amountCents']);
  });
}

function sameKeyCases(): void {
  it('OR «Retry by the same person»: la misma key es SAME y el historial tiene un registro', () => {
    const order = closed();
    settle(order, 28000, 'QR');

    expect(settle(order, 28000, 'QR', { now: at(70) })).toEqual({ result: 'SAME', fields: [] });
    expect(order.pullLog().map((entry) => entry.kind)).toEqual(['REFUND_DONE']);
    expect(first(order).doneAt).toEqual(at(60));
  });

  it('OR «Both gave the money back»: la otra persona, con su key, es REFUND_CONFLICT', () => {
    const order = closed();
    settle(order, 28000, 'QR');

    const second = settle(order, 28000, 'QR', { key: KEY_B, by: BOSS_ID });
    expect(second).toEqual({ result: 'REFUND_CONFLICT', fields: [] });
    expect([first(order).doneBy, first(order).lastKey]).toEqual([STAFF_ID, KEY_A]);
  });

  it('OR «Same account on two phones»: la misma persona con otra key también es REFUND_CONFLICT', () => {
    const order = closed();
    settle(order, 28000, 'QR');

    expect(settle(order, 28000, 'QR', { key: KEY_B }).result).toBe('REFUND_CONFLICT');
  });
}

function afterCorrectionCases(): void {
  it('OR «Retry after a correction»: Ana repite su key tras la corrección de Luis y sigue DUE', () => {
    const order = closed();
    settle(order, 28000, 'QR');
    reopen(order, at(60), BOSS_ID);

    expect(settle(order, 28000, 'QR', { now: at(120) }).result).toBe('REFUND_CONFLICT');
    expect([first(order).status, first(order).lastKey]).toEqual(['DUE', KEY_A]);
  });

  it('OR «Already removed»: registrar una VOID es REFUND_CONFLICT y sigue VOID', () => {
    const order = closed({ status: 'VOID', voidNote: 'x', voidedAt: at(20), voidedBy: STAFF_ID });

    expect(settle(order, 28000, 'QR', { key: KEY_B }).result).toBe('REFUND_CONFLICT');
    expect(first(order).status).toBe('VOID');
  });

  it('un número que no existe es REFUND_NOT_FOUND', () => {
    const order = closed();

    expect(settle(order, 28000, 'QR', { no: 2 }).result).toBe('REFUND_NOT_FOUND');
    expect(reopen(order, at(60), STAFF_ID, at(90), 2).result).toBe('REFUND_NOT_FOUND');
    expect(voidIt(order, 'x', KEY_A, 2).result).toBe('REFUND_NOT_FOUND');
  });
}

function ownStateCases(): void {
  it('OR «Paid order with a refund»: la devolución queda DONE y el pedido sigue PAID y DELIVERED', () => {
    const order = closed(
      { kind: 'EXTRA', note: 'Pagó dos veces' },
      {
        ...{ deliveryStatus: 'DELIVERED' as const, returnedAt: null, returnedBy: null },
        ...{ returnReason: null, returnedLines: null, deliveredAt: at(5), deliveredBy: STAFF_ID },
      }
    );

    expect(settle(order, 28000, 'CASH').result).toBe('DONE');
    expect([first(order).status, order.status, order.deliveryStatus]).toEqual([
      'DONE',
      'PAID',
      'DELIVERED',
    ]);
    expect(pulled(order)).toEqual([]);
  });
}

function reopenCases(): void {
  it('OR «Wrong method»: CASH por error, se corrige y se registra con QR', () => {
    const order = closed();
    settle(order, 28000, 'CASH');

    expect(reopen(order, at(60)).result).toBe('DONE');
    expect(settle(order, 28000, 'QR', { key: KEY_B, now: at(120) }).result).toBe('DONE');
    expect([first(order).method, first(order).lastKey]).toEqual(['QR', KEY_B]);
    expect(order.pullLog().map(({ kind, detail }) => `${kind} ${detail}`)).toEqual([
      'REFUND_DONE CASH 28000',
      'REFUND_BACK CASH 28000',
      'REFUND_DONE QR 28000',
    ]);
  });

  it('corregir borra lo registrado y conserva lastKey', () => {
    const order = closed();
    settle(order, 25000, 'QR', { note: 'rebaja' });

    reopen(order, at(60));

    expect(first(order)).toMatchObject({
      ...{ status: 'DUE' as const, returnedCents: null, method: null, doneNote: null },
      ...{ doneAt: null, doneBy: null, lastKey: KEY_A },
    });
  });
}

function reopenConflictCases(): void {
  it('OR «Late correction»: con la hora de un registro que ya se rehizo es REFUND_CONFLICT', () => {
    const order = closed();
    settle(order, 28000, 'CASH');
    reopen(order, at(60), BOSS_ID);
    settle(order, 28000, 'QR', { key: KEY_B, by: BOSS_ID, now: at(100) });

    expect(reopen(order, at(60), STAFF_ID, at(110)).result).toBe('REFUND_CONFLICT');
    expect([first(order).status, first(order).doneBy]).toEqual(['DONE', BOSS_ID]);
  });

  it('OR «Already due»: corregir dos veces da SAME y el historial tiene una sola corrección', () => {
    const order = closed();
    settle(order, 28000, 'QR');
    reopen(order, at(60));

    expect(reopen(order, at(60), STAFF_ID, at(95))).toEqual({ result: 'SAME', fields: [] });
    expect(reopen(order, at(1), STAFF_ID, at(95)).result).toBe('SAME');
    expect(order.pullLog().filter((entry) => entry.kind === 'REFUND_BACK')).toHaveLength(1);
  });

  it('la hora se compara al milisegundo', () => {
    const order = closed();
    settle(order, 28000, 'QR');

    expect(reopen(order, new Date(at(60).getTime() + 1)).result).toBe('REFUND_CONFLICT');
  });
}

function reopenVoidCases(): void {
  it('OR «Removed by mistake»: una UNUSED quitada vuelve a DUE sin la nota de la quita', () => {
    const order = orderIn('CANCELLED', ['RELEASED'], {
      paid: true,
      refunds: [refundOf({ kind: 'UNUSED', note: null })],
    });
    voidIt(order, 'No pagó');

    expect(reopen(order, at(60)).result).toBe('DONE');
    expect(first(order)).toMatchObject({ status: 'DUE', voidNote: null, voidedAt: null });
    expect(order.pullLog().at(-1)?.detail).toBe('VOID 10000: No pagó');
  });

  it('OR «Removed pair refund»: una PAIRS quitada no vuelve: REFUND_CONFLICT', () => {
    const lines = [{ lineNo: 1, units: 1, restock: false }];
    const order = closed({
      ...{ kind: 'PAIRS' as const, status: 'VOID' as const, lines },
      ...{ voidNote: 'Apareció', voidedAt: at(20), voidedBy: STAFF_ID },
    });

    expect(reopen(order, at(20)).result).toBe('REFUND_CONFLICT');
    expect(first(order).status).toBe('VOID');
  });
}

function voidCases(): void {
  it('OR «The money never arrived»: queda VOID con la nota, la persona y la hora; sigue RETURNED', () => {
    const order = closed();

    expect(voidIt(order, 'El pago era de otro pedido')).toEqual({ result: 'DONE', fields: [] });
    expect(first(order)).toMatchObject({
      ...{ status: 'VOID' as const, voidNote: 'El pago era de otro pedido' },
      ...{ voidedAt: at(60), voidedBy: STAFF_ID, lastKey: KEY_A },
    });
    expect(order.deliveryStatus).toBe('RETURNED');
    expect(order.pullLog()[0]?.detail).toBe('RETURN 28000: El pago era de otro pedido');
  });

  it('OR «Without a reason»: sin nota es INVALID en note y sigue DUE', () => {
    const order = closed();

    expect(voidIt(order, null)).toEqual({ result: 'INVALID', fields: ['note'] });
    expect(voidIt(order, '   ').fields).toEqual(['note']);
    expect(first(order).status).toBe('DUE');
  });
}

function voidConflictCases(): void {
  it('OR «Already given back»: quitar una DONE es REFUND_CONFLICT', () => {
    const order = closed();
    settle(order, 28000, 'QR');

    expect(voidIt(order, 'x', KEY_B).result).toBe('REFUND_CONFLICT');
    expect(first(order).status).toBe('DONE');
  });

  it('OR «Removal retried after a correction»: Ana repite su key tras la corrección y sigue DUE', () => {
    const order = closed();
    voidIt(order, 'No pagó');
    reopen(order, at(60), BOSS_ID);

    expect(voidIt(order, 'No pagó').result).toBe('REFUND_CONFLICT');
    expect(first(order).status).toBe('DUE');
  });

  it('quitar una VOID otra vez es SAME', () => {
    const order = closed();
    voidIt(order, 'No pagó');

    expect(voidIt(order, 'otra', KEY_B)).toEqual({ result: 'SAME', fields: [] });
  });
}

const pairOut = (afterDelivery = false): Partial<OrderRefund> => ({
  ...{ kind: 'PAIRS' as const, amountCents: 20000, note: null, afterDelivery },
  lines: [{ lineNo: 2, units: 1, restock: false }],
});

const twoPairs = (refund: Partial<OrderRefund>, options: OrderOptions): Order =>
  orderIn('PAID', ['SOLD', { status: 'SOLD', priceCents: 20000 }], {
    ...{ paid: true, deliveryAddress: 'Calle Sucre 123', ...options },
    refunds: [refundOf(refund)],
  });

function voidPairsCases(): void {
  it('OR «The missing pair appeared»: un PREPARED vuelve a PENDING con los dos pares', () => {
    const order = twoPairs(pairOut(), {
      ...{ deliveryStatus: 'PREPARED' as const, preparedAt: at(30), preparedBy: STAFF_ID },
    });

    expect(voidIt(order, 'Apareció el par').result).toBe('DONE');
    expect([order.deliveryStatus, order.preparedAt]).toEqual(['PENDING', null]);
    expect(order.pullLog().map((entry) => entry.kind)).toEqual(['REFUND_VOID', 'STEP_BACK']);
  });

  it('OR «The order left without it»: con el pedido SENT es CONFLICT y sigue DUE', () => {
    const order = twoPairs(pairOut(), {
      deliveryStatus: 'SENT',
      preparedAt: at(30),
      sentAt: at(40),
    });

    expect(voidIt(order, 'Apareció').result).toBe('CONFLICT');
    expect(first(order).status).toBe('DUE');
  });
}

function voidDeliveredPairsCases(): void {
  it('OR «Marked on the wrong delivered order»: queda VOID y el DELIVERED conserva su par', () => {
    const delivered = { deliveryStatus: 'DELIVERED' as const, deliveredAt: at(40) };
    const order = twoPairs(pairOut(true), delivered);

    expect(voidIt(order, 'Era otro pedido').result).toBe('DONE');
    expect([first(order).status, order.deliveryStatus]).toEqual(['VOID', 'DELIVERED']);
    expect(order.pullLog().map((entry) => entry.kind)).toEqual(['REFUND_VOID']);
  });

  it('una PAIRS de después de la entrega no se quita si el pedido ya no está DELIVERED', () => {
    const order = twoPairs(pairOut(true), { deliveryStatus: 'SENT', sentAt: at(40) });

    expect(voidIt(order, 'x').result).toBe('CONFLICT');
  });
}

function twoPartsCases(): void {
  it('OR «Rest of a refund sent in two parts»: la 1 DONE con 15000 y una EXTRA DUE de 13000', () => {
    const order = closed();

    const rest = { no: 2, kind: 'EXTRA' as const, amountCents: 13000 };
    const note = 'Resto de la devolución 1';
    expect(order.openRefund({ ...rest, note }, STAFF_ID, at(50)).result).toBe('DONE');
    expect(settle(order, 15000, 'QR', { note: 'Primera parte' }).result).toBe('DONE');
    const shown = order.refunds.map(({ kind, status, returnedCents, amountCents }) => [
      ...[kind, status],
      returnedCents ?? amountCents,
    ]);
    expect(shown).toEqual([
      ['RETURN', 'DONE', 15000],
      ['EXTRA', 'DUE', 13000],
    ]);
  });
}

// Un pedido cerrado con su `UNUSED` y el caso dado.
const withUnused = (
  status: 'CANCELLED' | 'REJECTED',
  reason: Order['attentionReason'],
  extra: OrderRefund[] = []
): Order =>
  orderIn(status, ['RELEASED'], {
    ...{ paid: true, attentionReason: reason },
    refunds: [refundOf({ kind: 'UNUSED', note: null }), ...extra],
  });

function caseClosedCases(): void {
  it('OL «Case closed by its refund»: registrar limpia el caso y corregir lo trae sin otro evento', () => {
    const order = withUnused('CANCELLED', 'CANCELLED_WITH_PAYMENT');

    settle(order, 10000, 'QR');
    expect(order.attentionReason).toBeNull();
    reopen(order, at(60));
    expect(order.attentionReason).toBe('CANCELLED_WITH_PAYMENT');
    expect(pulled(order)).toEqual([]);
  });

  it('quitar la UNUSED de un REJECTED limpia PAYMENT_ON_CLOSED_ORDER y corregir lo trae', () => {
    const order = withUnused('REJECTED', 'PAYMENT_ON_CLOSED_ORDER');

    voidIt(order, 'El pago era de otro pedido');
    expect(order.attentionReason).toBeNull();
    reopen(order, at(60));
    expect([order.attentionReason, pulled(order)]).toEqual(['PAYMENT_ON_CLOSED_ORDER', []]);
  });
}

function caseStaysCases(): void {
  it('OL «Another case stays open»: con SALE_AFTER_CLOSE, registrar la UNUSED no lo toca', () => {
    const order = withUnused('CANCELLED', 'SALE_AFTER_CLOSE');

    settle(order, 10000, 'QR');
    expect(order.attentionReason).toBe('SALE_AFTER_CLOSE');
    reopen(order, at(60));
    expect(order.attentionReason).toBe('SALE_AFTER_CLOSE');
  });

  it('OL «Another refund leaves the case open»: registrar la EXTRA deja PAYMENT_ON_CLOSED_ORDER', () => {
    const gone = { status: 'VOID' as const, voidNote: 'x', voidedAt: at(5), voidedBy: STAFF_ID };
    const order = orderIn('CANCELLED', ['RELEASED'], {
      ...{ paid: true, attentionReason: 'PAYMENT_ON_CLOSED_ORDER' as const },
      refunds: [refundOf({ kind: 'UNUSED', note: null, ...gone }), refundOf({ no: 2 })],
    });

    expect(settle(order, 10000, 'QR', { no: 2 }).result).toBe('DONE');
    expect(order.attentionReason).toBe('PAYMENT_ON_CLOSED_ORDER');
  });
}

describe('settleRefundChange, registrar', () => {
  registerCases();
  registerInvalidCases();
  sameKeyCases();
  afterCorrectionCases();
  ownStateCases();
});

describe('reopenRefundChange, corregir', () => {
  reopenCases();
  reopenConflictCases();
  reopenVoidCases();
});

describe('voidRefundChange, quitar', () => {
  voidCases();
  voidConflictCases();
  voidPairsCases();
  voidDeliveredPairsCases();
});

describe('devoluciones: en dos partes y el caso de atención', () => {
  twoPartsCases();
  caseClosedCases();
  caseStaysCases();
});
