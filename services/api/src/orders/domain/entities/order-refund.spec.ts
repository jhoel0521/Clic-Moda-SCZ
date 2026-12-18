import { at, orderIn, refundOf, STAFF_ID } from '../../testing/order-builders.js';
import type { OrderProps } from './order.entity.js';
import type { Change } from './order-reconcile.js';
import {
  addRefund,
  nextRefundNo,
  pairsCents,
  refundDetail,
  refundNote,
  unitsLeft,
  unitsOut,
  type OrderRefund,
} from './order-refund.js';

// Un pedido `PAID` de dos líneas: la 1 de 2 pares de Bs 150,00 y la 2 de 1 par de Bs 200,00.
const twoLines = (refunds: OrderRefund[] = []): OrderProps =>
  orderIn(
    'PAID',
    [
      { status: 'SOLD', units: 2, priceCents: 15000 },
      { status: 'SOLD', priceCents: 20000 },
    ],
    { paid: true, refunds }
  ).snapshot();

const pairOut = (status: OrderRefund['status']): OrderRefund =>
  refundOf({
    kind: 'PAIRS',
    status,
    amountCents: 15000,
    note: null,
    lines: [{ lineNo: 1, units: 1, restock: false }],
  });

function withoutRefundsCases(): void {
  it('sin devoluciones no sale ningún par y quedan todos', () => {
    const props = twoLines();

    expect([unitsOut(props.refunds, 1), unitsOut(props.refunds, 2)]).toEqual([0, 0]);
    expect([unitsLeft(props, 1), unitsLeft(props, 2)]).toEqual([2, 1]);
    expect(pairsCents(props)).toBe(50000);
  });

  it('una línea que no existe no tiene pares', () => {
    expect(unitsLeft(twoLines(), 3)).toBe(0);
  });
}

function pairOutCases(): void {
  it('con 1 de los 2 pares de la línea 1 apartado queda 1 y el precio baja en uno', () => {
    const props = twoLines([pairOut('DUE')]);

    expect([unitsOut(props.refunds, 1), unitsLeft(props, 1), unitsLeft(props, 2)]).toEqual([
      1, 1, 1,
    ]);
    expect(pairsCents(props)).toBe(35000);
  });

  it('una devolución DONE sigue apartando su par', () => {
    const props = twoLines([pairOut('DONE')]);

    expect([unitsLeft(props, 1), pairsCents(props)]).toEqual([1, 35000]);
  });

  it('una VOID no cuenta: sus pares volvieron al pedido', () => {
    const props = twoLines([pairOut('VOID')]);

    expect([unitsOut(props.refunds, 1), unitsLeft(props, 1), pairsCents(props)]).toEqual([
      0, 2, 50000,
    ]);
  });
}

function otherKindsCases(): void {
  it('una EXTRA o un cierre no apartan pares', () => {
    const props = twoLines([refundOf(), refundOf({ no: 2, kind: 'RETURN', note: null })]);

    expect([unitsLeft(props, 1), pairsCents(props)]).toEqual([2, 50000]);
  });
}

function detailCases(): void {
  it('refundDetail: código y centavos, y la nota después de dos puntos', () => {
    expect(refundDetail('QR', 25000, 'Pagó 250 por la rebaja')).toBe(
      'QR 25000: Pagó 250 por la rebaja'
    );
    expect(refundDetail('RETURN', 28000, null)).toBe('RETURN 28000');
  });

  it('refundDetail con una nota de 300 caracteres cabe en 340', () => {
    const detail = refundDetail('TRANSFER', 2_000_000, 'a'.repeat(300));

    expect(detail.length).toBeLessThanOrEqual(340);
  });
}

function numberCases(): void {
  it('nextRefundNo: el mayor más 1, contando las VOID', () => {
    expect(nextRefundNo([])).toBe(1);
    expect(nextRefundNo([refundOf({ no: 1 }), refundOf({ no: 2, status: 'VOID' })])).toBe(3);
  });
}

function addCases(): void {
  it('addRefund abre una DUE con el número siguiente y anota REFUND_DUE', () => {
    const change: Change = { props: twoLines([refundOf()]), events: [] };

    const data = { kind: 'RETURN' as const, amountCents: 50000, note: null, lines: [] };
    const added = addRefund(change, { ...data, afterDelivery: false }, STAFF_ID, at(60));

    expect(added).toMatchObject({ no: 2, status: 'DUE', openedAt: at(60), openedBy: STAFF_ID });
    expect([added.doneAt, added.voidedAt, added.lastKey]).toEqual([null, null, null]);
    expect(change.props.refunds.map((refund) => refund.no)).toEqual([1, 2]);
    expect(change.log).toEqual([
      { kind: 'REFUND_DUE', detail: 'RETURN 50000', by: STAFF_ID, at: at(60) },
    ]);
  });
}

function noteCases(): void {
  it('refundNote: ausente o en blanco es null; más de 300 caracteres no vale', () => {
    expect(refundNote(null)).toEqual({ value: null, ok: true });
    expect(refundNote('   ')).toEqual({ value: null, ok: true });
    expect(refundNote('  Pagó   dos veces ')).toEqual({ value: 'Pagó dos veces', ok: true });
    expect(refundNote('a'.repeat(301))).toEqual({ value: null, ok: false });
  });
}

describe('order-refund: las cuentas de los pares', () => {
  withoutRefundsCases();
  pairOutCases();
  otherKindsCases();
});

describe('order-refund: datos, número e historial', () => {
  detailCases();
  numberCases();
  addCases();
  noteCases();
});
