import { expect, it } from 'vitest';
import { line, order, refund, voidRefund } from '../components/pedidos/order-fixtures';
import {
  dayMonth,
  moneyInput,
  nextRefundNo,
  oldestDue,
  pairsCents,
  pairsText,
  parseMoney,
  qrChatLink,
  readRefundDetail,
  reasonText,
  refundStateText,
  returnedAfterDelivery,
  shownRefunds,
  sinceText,
  unitsLeft,
} from './refunds';

it('parseMoney: «250,50» y «250.50» son 25050', () => {
  expect(parseMoney('250,50')).toBe(25050);
  expect(parseMoney('250.50')).toBe(25050);
  expect(parseMoney(' 280 ')).toBe(28000);
  expect(parseMoney('250,5')).toBe(25050);
});

it('parseMoney: «1.250,00», «1250,00» y «1.250» son 125000', () => {
  expect(parseMoney('1.250,00')).toBe(125000);
  expect(parseMoney('1250,00')).toBe(125000);
  expect(parseMoney('1.250')).toBe(125000);
});

it('parseMoney: letras, «250,505» y «1,250» no valen', () => {
  for (const text of ['abc', '25o', '250,505', '1,250', '', 'Bs 250', '-250', '1.25.0']) {
    expect(parseMoney(text)).toBeNull();
  }
});

it('el monto en el campo se escribe con coma: «280,00»', () => {
  expect(moneyInput(28000)).toBe('280,00');
  expect(moneyInput(25050)).toBe('250,50');
});

it('unitsLeft: una línea de 2 pares con 1 apartado deja 1, y sin `outUnits` deja todos', () => {
  expect(unitsLeft({ units: 2, outUnits: 1 })).toBe(1);
  expect(unitsLeft({ units: 2 })).toBe(2);
  expect(pairsCents([line({ units: 2, outUnits: 1, priceCents: 15000 }), line({ lineNo: 2 })])).toBe(43000);
});

it('AO Opened late at night — abierta a las 23:50 y son las 0:10: «desde ayer»', () => {
  expect(sinceText('2026-12-17T03:50:00Z', '2026-12-17T04:10:00Z')).toBe('desde ayer');
});

it('AO Phone clock is wrong — con la hora del servidor, una abierta ayer dice «desde ayer» aunque el teléfono atrase', () => {
  const serverNow = '2026-12-17T15:00:00Z';
  expect(sinceText('2026-12-16T15:00:00Z', serverNow)).toBe('desde ayer');
  expect(sinceText('2026-12-17T13:00:00Z', serverNow)).toBe('desde hoy');
  expect(sinceText('2026-12-14T15:00:00Z', serverNow)).toBe('hace 3 días');
});

it('la fecha del bloque es «17/12» en La Paz, aunque en UTC ya sea otro día', () => {
  expect(dayMonth('2026-12-18T02:00:00Z')).toBe('17/12');
});

it('el `no` nuevo es el mayor más 1, contando las quitadas; sin ninguna, 1', () => {
  expect(nextRefundNo([])).toBe(1);
  expect(nextRefundNo([refund({ no: 1 }), voidRefund({ no: 3 }), refund({ no: 2 })])).toBe(4);
});

it('el estado de una devolución: por devolver, devuelta, devuelta con menos y quitada', () => {
  expect(refundStateText(refund())).toBe('Por devolver Bs 280,00');
  const done = refund({ status: 'DONE', returnedCents: 28000, method: 'CASH' });
  expect(refundStateText(done)).toBe('Devuelto Bs 280,00 en efectivo');
  const less = refund({ status: 'DONE', returnedCents: 25000, method: 'QR' });
  expect(refundStateText(less)).toBe('Devuelto Bs 250,00 de Bs 280,00 por QR');
  expect(refundStateText(voidRefund())).toBe('No había nada que devolver');
});

it('el motivo en el bloque: cierre, pago de un cancelado o rechazado, pares y otro motivo', () => {
  expect(reasonText(refund(), order())).toBe('Pedido cerrado');
  expect(reasonText(refund({ kind: 'UNUSED' }), order({ status: 'CANCELLED' }))).toBe('Pagó un pedido cancelado');
  expect(reasonText(refund({ kind: 'UNUSED' }), order({ status: 'REJECTED' }))).toBe('Pagó un pedido rechazado');
  expect(reasonText(refund({ kind: 'EXTRA', note: 'Pagó dos veces' }), order())).toBe('Pagó dos veces');
});

it('los pares de una devolución: «Mocasín 37 café» y «Mocasín 37 café, 1 par de 2»', () => {
  const mocassin = line({ productName: 'Mocasín', color: 'café', units: 2 });
  const one = { lines: [{ lineNo: 1, units: 1, restock: false, state: null }] };
  const both = { lines: [{ lineNo: 1, units: 2, restock: true, state: 'PENDING' as const }] };
  expect(pairsText(one, [mocassin])).toBe('Mocasín 37 café, 1 par de 2');
  expect(pairsText(both, [mocassin])).toBe('Mocasín 37 café, 2 pares');
  expect(pairsText(one, [line({ productName: 'Mocasín', color: 'café' })])).toBe('Mocasín 37 café');
});

it('AO Removed the only refund — una sola quitada sigue en el bloque', () => {
  expect(shownRefunds(order({ refunds: [voidRefund()] }))).toHaveLength(1);
  const two = order({ refunds: [voidRefund({ no: 1 }), refund({ no: 2, kind: 'EXTRA', note: 'x' })] });
  expect(shownRefunds(two).map((item) => item.no)).toEqual([2]);
});

it('AO Removed refund with the case open — la UNUSED quitada sigue mientras el caso está abierto', () => {
  const refunds = [voidRefund({ no: 1, kind: 'UNUSED' }), refund({ no: 2, kind: 'EXTRA', status: 'DONE' })];
  const open = order({ status: 'CANCELLED', attentionReason: 'PAYMENT_ON_CLOSED_ORDER', refunds });
  expect(shownRefunds(open).map((item) => item.no)).toEqual([1, 2]);
  expect(shownRefunds({ ...open, attentionReason: null }).map((item) => item.no)).toEqual([2]);
});

it('la principal es la por devolver más antigua', () => {
  const older = refund({ no: 2, openedAt: '2026-12-15T10:00:00Z' });
  expect(oldestDue([refund({ no: 1, status: 'DONE' }), refund({ no: 3 }), older])).toBe(older);
  expect(oldestDue([voidRefund()])).toBeNull();
});

it('un par devuelto después de la entrega cuenta solo si su devolución está viva', () => {
  const late = refund({ kind: 'PAIRS', afterDelivery: true });
  expect(returnedAfterDelivery([late])).toBe(true);
  expect(returnedAfterDelivery([{ ...late, status: 'VOID' }])).toBe(false);
  expect(returnedAfterDelivery([refund({ kind: 'PAIRS', afterDelivery: false })])).toBe(false);
});

it('AO Ask for her QR — el chat lleva el texto escrito con su nombre y su código', () => {
  const text = encodeURIComponent(
    'Hola Ana, te escribimos por tu pedido A-0012. Para devolverte tu dinero, mándanos por aquí tu QR o dinos cómo prefieres recibirlo.'
  );
  expect(qrChatLink(order())).toBe(`https://wa.me/59171234567?text=${text}`);
});

it('el detalle del historial se lee como código, centavos y nota', () => {
  expect(readRefundDetail('QR 25000: Pagó 250 por la rebaja')).toEqual({
    code: 'QR',
    cents: 25000,
    note: 'Pagó 250 por la rebaja',
  });
  expect(readRefundDetail('RETURN 28000')).toEqual({ code: 'RETURN', cents: 28000, note: null });
});
