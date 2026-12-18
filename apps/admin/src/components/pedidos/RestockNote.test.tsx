import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import type { Order } from '../../lib/orders';
import { closedOrder, line, MOCASSIN, order, pairRefund } from './order-fixtures';
import RestockNote, { backText, pairsBack } from './RestockNote';

afterEach(cleanup);

const after = (state: 'APPLIED' | 'PENDING' | 'FAILED' | null, restock = true) =>
  pairRefund({ afterDelivery: true, lines: [{ lineNo: 2, units: 1, restock, state }] });
const deliveredWith = (refund: ReturnType<typeof pairRefund>): Order =>
  order({ deliveryStatus: 'DELIVERED', lines: [{ ...MOCASSIN, outUnits: 1 }], refunds: [refund] });
const note = (value: Order) => render(<RestockNote order={value} line={value.lines[0]!} />);

it('AO Returned after delivery — el par dice «Devuelto» y si volvió a Inventario', () => {
  note(deliveredWith(after('APPLIED')));

  expect(screen.getByText('Devuelto. Volvió a Inventario')).toBeInTheDocument();
});

it('AO Returned after delivery — se está sumando, no llegó (con enlace) o no vuelve a la venta', () => {
  note(deliveredWith(after('PENDING')));
  expect(screen.getByText('Devuelto. Registrándose…')).toBeInTheDocument();
  cleanup();
  note(deliveredWith(after('FAILED')));
  expect(screen.getByRole('link', { name: 'Inventario' })).toHaveAttribute('href', '/productos');
  cleanup();
  note(deliveredWith(after(null, false)));
  expect(screen.getByText('Devuelto. No vuelve a la venta')).toBeInTheDocument();
});

it('AO One pair does not go — apartado antes de la entrega dice «No sale: va con devolución», también sin cerrar', () => {
  note(order({ lines: [{ ...MOCASSIN, outUnits: 1 }], refunds: [pairRefund()] }));

  expect(screen.getByText('No sale: va con devolución')).toBeInTheDocument();
});

it('en un cerrado, un par ya apartado no dice si vuelve a la venta: no iba en el cierre', () => {
  note(closedOrder({ lines: [{ ...MOCASSIN, outUnits: 1 }], refunds: [pairRefund()] }));

  expect(screen.getByText('No sale: va con devolución')).toBeInTheDocument();
  expect(screen.queryByText('No vuelve a la venta')).not.toBeInTheDocument();
});

it('pairsBack y backText cuentan solo los pares que quedan (`unitsLeft`)', () => {
  const lines = [line({ lineNo: 1, units: 2, outUnits: 1 }), line({ lineNo: 2, units: 1 })];

  expect(pairsBack(lines, [1])).toEqual({ back: 1, total: 2 });
  expect(backText(lines, [1, 2])).toBe('2 de 2 pares vuelven a la venta');
  expect(backText([line()], [1])).toBe('1 de 1 pares vuelve a la venta');
});
