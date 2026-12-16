import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import ConfirmDialog from './ConfirmDialog';

afterEach(cleanup);

const open = (message?: string | string[]) =>
  render(
    <ConfirmDialog
      title="Cancelar pedido"
      code="A-0012"
      totalCents={28000}
      message={message}
      confirmLabel="Cancelar pedido"
      busy={false}
      onConfirm={vi.fn()}
      onClose={vi.fn()}
    />
  );

it('Diálogo: con `message` pinta el párrafo bajo el total', () => {
  open('Devuelve el dinero a la clienta.');

  expect(screen.getByText('Devuelve el dinero a la clienta.')).toBeInTheDocument();
  expect(screen.getByText('Bs 280,00')).toBeInTheDocument();
});

it('Diálogo: con varios textos pinta un párrafo por texto', () => {
  open(['Uno.', 'Dos.']);

  expect(screen.getByText('Uno.')).toBeInTheDocument();
  expect(screen.getByText('Dos.')).toBeInTheDocument();
});

it('Diálogo: sin `message` solo muestra el código y el total', () => {
  const { container } = open();

  expect(container.querySelectorAll('p')).toHaveLength(2);
});

it('Diálogo: el foco empieza en «Volver», la opción segura', () => {
  open();

  expect(screen.getByRole('button', { name: 'Volver' })).toHaveFocus();
});
