import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import type { DispatchItem } from '../../lib/dispatch';
import { terminalItem } from './dispatch-fixtures';
import type { Failure } from './step-actions';
import TerminalGroup, { type TerminalGroupProps } from './TerminalGroup';

afterEach(cleanup);

const T1 = terminalItem('t1', 'A-0003');
const T2 = terminalItem('t2', 'A-0004', { contact: { name: 'Eva', phone: '1', recipientName: 'Eva', city: 'Tarija' } });
const T3 = terminalItem('t3', 'A-0006');

function show(items: DispatchItem[], over: Partial<TerminalGroupProps> = {}) {
  const props = { onToggle: vi.fn(), onSend: vi.fn() };
  const all: TerminalGroupProps = {
    items,
    unchecked: new Set(),
    flying: new Set(),
    failed: {},
    ...props,
    ...over,
  };
  const view = render(<TerminalGroup {...all} />);
  const rerender = (next: Partial<TerminalGroupProps>) => view.rerender(<TerminalGroup {...all} {...next} />);
  return { ...props, rerender };
}

const button = (name: RegExp | string) => screen.getByRole('button', { name });

it('DB Terminal orders leave together — cada fila trae código con enlace, ciudad, quien recibe y primer par', () => {
  show([T1, T2]);

  expect(screen.getByRole('link', { name: 'A-0004' })).toHaveAttribute('href', '/pedidos/t2');
  const row = screen.getByRole('link', { name: 'A-0004' }).closest('li')!;
  expect(within(row).getByText('Tarija')).toBeInTheDocument();
  expect(within(row).getByText('Eva · Sandalia Mía 37 · B-3')).toBeInTheDocument();
  expect(within(row).getByRole('checkbox', { name: 'Llevar A-0004' })).toBeChecked();
});

it('DB One stays — con uno desmarcado el botón dice «Llevar los 2» y manda solo esos', () => {
  const { onSend } = show([T1, T2, T3], { unchecked: new Set(['t2']) });

  fireEvent.click(button('Llevar los 2'));

  expect(onSend).toHaveBeenCalledWith([T1, T3]);
});

it('DB One has a problem — el botón cuenta los otros 2 y el del problema va con su motivo y «Ver»', () => {
  const problem = { kind: 'PAIR_DAMAGED' as const, note: null, at: T2.paidAt };
  show([T1, T2, T3].map((one) => (one.id === 't2' ? { ...one, problem } : one)));

  expect(button('Llevar los 2')).toBeInTheDocument();
  expect(screen.queryByRole('checkbox', { name: 'Llevar A-0004' })).not.toBeInTheDocument();
  expect(screen.getByText('El par está dañado')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Ver' })).toHaveAttribute('href', '/pedidos/t2');
});

it('DB None marked — el botón dice «Llevar» y no se puede tocar', () => {
  const { onSend } = show([T1, T2], { unchecked: new Set(['t1', 't2']) });

  expect(button('Llevar')).toBeDisabled();
  fireEvent.click(button('Llevar'));

  expect(onSend).not.toHaveBeenCalled();
});

it('DB A new one arrives while choosing — el nuevo entra marcado, el desmarcado sigue y cambia el número', () => {
  const view = show([T1, T2], { unchecked: new Set(['t2']) });
  expect(button('Llevar 1')).toBeInTheDocument();

  view.rerender({ items: [T1, T2, T3], unchecked: new Set(['t2']) });

  expect(screen.getByRole('checkbox', { name: 'Llevar A-0006' })).toBeChecked();
  expect(screen.getByRole('checkbox', { name: 'Llevar A-0004' })).not.toBeChecked();
  expect(button('Llevar los 2')).toBeInTheDocument();
});

// Como el tablero: al tocar «Llevar», los pedidos del lote quedan en vuelo en el mismo toque.
function Sending({ items, onToggle }: { items: DispatchItem[]; onToggle: () => void }) {
  const [flying, setFlying] = useState<ReadonlySet<string>>(new Set());
  const send = (batch: DispatchItem[]) => setFlying(new Set(batch.map((one) => one.id)));
  return (
    <TerminalGroup items={items} unchecked={new Set()} flying={flying} failed={{}} onToggle={onToggle} onSend={send} />
  );
}

it('DB Touched while it is being sent — la casilla y el botón no cambian y cada fila dice «Guardando…»', () => {
  const onToggle = vi.fn();
  const view = render(<Sending items={[T1, T2, T3]} onToggle={onToggle} />);
  fireEvent.click(button('Llevar los 3'));
  view.rerender(<Sending items={[T2, T3]} onToggle={onToggle} />);

  fireEvent.click(screen.getByRole('checkbox', { name: 'Llevar A-0004' }));

  expect(onToggle).not.toHaveBeenCalled();
  expect(button('Llevar los 3')).toHaveAttribute('aria-disabled', 'true');
  expect(screen.getAllByText('Guardando…')).toHaveLength(2);
});

it('DB One fails — la fila que falló muestra su motivo', () => {
  const failed: Record<string, Failure> = {
    t2: { kind: 'save', text: 'No se pudo guardar. Revisa la conexión', route: 'sent', from: 'PREPARED' },
  };
  show([T1, T2], { failed });

  expect(screen.getByText('No se pudo guardar. Revisa la conexión')).toBeInTheDocument();
});

it('DB Terminal orders leave together — sin pedidos de terminal no se pinta', () => {
  show([]);

  expect(screen.queryByText('Terminal')).not.toBeInTheDocument();
});

it('DB Touched while it is being sent — «Guardando…» va sin triángulo y el botón baja de tono', () => {
  show([T1, T2], { flying: new Set(['t1', 't2']) });

  const row = screen.getByRole('link', { name: 'A-0003' }).closest('li')!;
  expect(within(row).getByText('Guardando…').closest('p')!.querySelector('svg')).toBeNull();
  expect(button('Llevar los 2')).toHaveAttribute('aria-busy', 'true');
});
