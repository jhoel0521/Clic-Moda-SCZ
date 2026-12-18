import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import type { HistoryEntry } from '../../lib/delivery-steps';
import OrderHistory from './OrderHistory';

afterEach(cleanup);

const entry = (kind: HistoryEntry['kind'], detail: string | null): HistoryEntry => ({
  kind,
  detail,
  at: '2026-12-15T14:00:00Z',
  by: 'Ana',
});

it('Historial — cada cambio de una devolución con su monto, su medio y su nota', () => {
  render(
    <OrderHistory
      items={[
        entry('REFUND_DONE', 'QR 28000'),
        entry('REFUND_BACK', 'CASH 28000'),
        entry('REFUND_DONE', 'CASH 28000: Lo llevó en mano'),
        entry('REFUND_DUE', 'RETURN 28000'),
        entry('RETURNED', 'NOT_DELIVERED'),
      ]}
    />
  );

  expect(screen.getByText('Devuelto Bs 280,00 por QR')).toBeInTheDocument();
  expect(screen.getByText('Se corrigió: Devuelto Bs 280,00 en efectivo')).toBeInTheDocument();
  expect(screen.getByText('Devuelto Bs 280,00 en efectivo. Lo llevó en mano')).toBeInTheDocument();
  expect(screen.getByText('Por devolver Bs 280,00: Pedido cerrado')).toBeInTheDocument();
  expect(screen.getAllByText(/· Ana$/)).toHaveLength(5);
});

it('una devolución quitada, con su motivo, y su corrección', () => {
  render(
    <OrderHistory
      items={[
        entry('REFUND_BACK', 'VOID 28000: Era de otro pedido'),
        entry('REFUND_VOID', 'UNUSED 28000: Era de otro pedido'),
      ]}
    />
  );

  expect(
    screen.getByText('Se corrigió: No había nada que devolver, Bs 280,00. Era de otro pedido')
  ).toBeInTheDocument();
  expect(
    screen.getByText('No había nada que devolver: Pago de un pedido cerrado, Bs 280,00. Era de otro pedido')
  ).toBeInTheDocument();
});

it('sin entradas no pinta el historial', () => {
  const { container } = render(<OrderHistory items={[]} />);

  expect(container).toBeEmptyDOMElement();
});
