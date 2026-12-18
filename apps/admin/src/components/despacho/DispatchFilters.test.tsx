import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import type { ModeKey } from '../../lib/dispatch';
import DispatchFilters from './DispatchFilters';

afterEach(cleanup);

const COUNTS = { recojo: 3, yango: 5, terminal: 3 };

// El filtro con su estado, como lo lleva el tablero.
function Harness({ onQ = vi.fn(), onModes = vi.fn() }) {
  const [modes, setModes] = useState<ModeKey[]>([]);
  const change = (next: ModeKey[]) => {
    setModes(next);
    onModes(next);
  };
  return <DispatchFilters q="" modes={modes} counts={COUNTS} deliveredToday={6} onQ={onQ} onModes={change} />;
}

it('DB The board filters and searches on the spot — casillas con su cantidad, varias a la vez', () => {
  const onModes = vi.fn();
  render(<Harness onModes={onModes} />);

  fireEvent.click(screen.getByRole('checkbox', { name: 'Yango 5' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Terminal 3' }));

  expect(onModes).toHaveBeenLastCalledWith(['yango', 'terminal']);
  expect(screen.getByRole('checkbox', { name: 'Yango 5' })).toBeChecked();
  expect(screen.getByRole('checkbox', { name: 'Recojo 3' })).not.toBeChecked();
});

it('DB The board filters and searches on the spot — buscar avisa con cada tecla, sin pedir nada', () => {
  const onQ = vi.fn();
  render(<Harness onQ={onQ} />);

  fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar pedidos' }), { target: { value: 'sandalia' } });

  expect(onQ).toHaveBeenCalledWith('sandalia');
});

it('DB Coming back to the board keeps the place — «Entregados hoy N» lleva a «Entregados y cerrados»', () => {
  render(<Harness />);

  const link = screen.getByRole('link', { name: 'Entregados hoy 6' });

  expect(link).toHaveAttribute('href', '/pedidos?grupo=pagados&entrega=entregados');
});

it('DB On a phone one column fills the screen — buscar y filtro comparten fila; el filtro abre una hoja', () => {
  render(<Harness />);

  fireEvent.click(screen.getByRole('button', { name: 'Filtro' }));

  const sheet = screen.getByRole('dialog', { name: 'Filtrar pedidos' });
  expect(within(sheet).getByRole('checkbox', { name: 'Terminal 3' })).toBeInTheDocument();
  expect(within(sheet).getByRole('button', { name: 'Listo' })).toBeInTheDocument();
});
