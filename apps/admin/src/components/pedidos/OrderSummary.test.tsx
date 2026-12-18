import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { MOCASSIN, line, order, pairRefund, refund, twoPairs } from './order-fixtures';
import OrderSummary from './OrderSummary';

afterEach(cleanup);

const lineOf = (name: string) => within(screen.getByText(name).closest('li')!);

it('AO One pair does not go — el par apartado dice «No sale: va con devolución» y no suma al importe', () => {
  render(<OrderSummary order={twoPairs({ lines: [line(), { ...MOCASSIN, outUnits: 1 }], refunds: [pairRefund()] })} />);

  expect(lineOf('Mocasín').getByText('No sale: va con devolución')).toBeInTheDocument();
  expect(lineOf('Mocasín').getByText('Bs 200,00').tagName).toBe('S');
  expect(screen.getByText('Total').nextElementSibling).toHaveTextContent('Bs 280,00');
  expect(lineOf('Sandalia Mia').queryByText(/No sale/)).not.toBeInTheDocument();
});

it('Line of two pairs — con 1 de 2 apartado, la línea cobra uno y dice cuántos no salen', () => {
  const two = line({ units: 2, priceCents: 15000, outUnits: 1 });
  const out = refund({
    kind: 'PAIRS',
    amountCents: 15000,
    lines: [{ lineNo: 1, units: 1, restock: false, state: null }],
  });
  render(<OrderSummary order={order({ totalCents: 30000, lines: [two], refunds: [out] })} />);

  expect(screen.getByText('1 par no sale: va con devolución')).toBeInTheDocument();
  expect(screen.getAllByText('Bs 150,00')).toHaveLength(2);
});

it('sin pares apartados, el importe y el total son los de siempre', () => {
  render(<OrderSummary order={order()} />);

  expect(screen.getAllByText('Bs 280,00')).toHaveLength(2);
  expect(screen.queryByText(/va con devolución/)).not.toBeInTheDocument();
});

it('una devolución de pares quitada ya no aparta el par', () => {
  const removed = pairRefund({ status: 'VOID', voidNote: 'Apareció', voidedAt: '2026-12-17T17:00:00Z' });
  render(<OrderSummary order={twoPairs({ refunds: [removed] })} />);

  expect(screen.queryByText(/No sale/)).not.toBeInTheDocument();
  expect(screen.getByText('Total').nextElementSibling).toHaveTextContent('Bs 480,00');
});
