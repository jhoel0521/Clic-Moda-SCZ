import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { DispatchItem } from '../../lib/dispatch';
import DispatchCard, { type DispatchCardProps } from './DispatchCard';
import { ID_A, item, SERVER_NOW } from './dispatch-fixtures';
import type { Failure } from './step-actions';

afterEach(cleanup);

const NOW = Date.parse(SERVER_NOW);

function show(target: DispatchItem, over: Partial<DispatchCardProps> = {}) {
  const onStep = vi.fn();
  const props = { item: target, now: NOW, flying: false, failure: null, locked: false, onStep, ...over };
  render(<DispatchCard {...props} />);
  return onStep;
}

const SAVE_FAILURE: Failure = {
  kind: 'save',
  text: 'No se pudo guardar. Revisa la conexión',
  route: 'prepared',
  from: 'PENDING',
};

it('DB The board has three columns and one tap per step — cada paso ofrece un solo botón con su nombre', () => {
  const cases: [Partial<DispatchItem>, string][] = [
    [{ deliveryStatus: 'PENDING' }, 'Listo'],
    [{ deliveryStatus: 'PREPARED', deliveryMode: 'PICKUP' }, 'Entregado'],
    [{ deliveryStatus: 'PREPARED', deliveryMode: 'DELIVERY' }, 'Salió'],
    [{ deliveryStatus: 'SENT', deliveryMode: 'DELIVERY', sentAt: SERVER_NOW }, 'Entregado'],
  ];
  for (const [over, label] of cases) {
    show(item(over));
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.getByRole('button', { name: label })).toBeInTheDocument();
    cleanup();
  }
});

it('DB Prepare with one tap — tocar «Listo» manda el paso de ese pedido', () => {
  const onStep = show(item());

  fireEvent.click(screen.getByRole('button', { name: 'Listo' }));

  expect(onStep).toHaveBeenCalledWith(expect.objectContaining({ id: ID_A }), 'prepared');
});

it('DB Order that cannot advance from the card — sin dirección dice «Falta la dirección» y «Ver»', () => {
  show(item({ deliveryMode: 'DELIVERY', deliveryStatus: 'PENDING', missing: 'ADDRESS' }));

  expect(screen.getByText('Falta la dirección')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Ver' })).toHaveAttribute('href', `/pedidos/${ID_A}`);
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});

it('DB Order that cannot advance from the card — con un problema abierto dice el problema y ofrece «Ver»', () => {
  const problem = { kind: 'PAIR_MISSING' as const, note: null, at: SERVER_NOW };
  show(item({ problem, alert: 'PROBLEM' }));

  expect(screen.getByText('El par no aparece')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Ver' })).toBeInTheDocument();
});

it("DB The board looks balanced on the team's phones — el código es el enlace y el botón va fuera de él", () => {
  show(item());

  const link = screen.getByRole('link', { name: 'A-0012' });
  expect(link).toHaveAttribute('href', `/pedidos/${ID_A}`);
  expect(link.className).toContain('after:inset-0');
  expect(screen.getByRole('button', { name: 'Listo' }).closest('a')).toBeNull();
});

it('DB Long content on a small phone — producto, talla, más pares y estante, cada uno en su línea cortada', () => {
  const lines = [
    { productName: 'Sandalia '.repeat(7), size: '37', color: 'beige', sku: 'S', units: 1, location: 'B-3' },
    { productName: 'Bota', size: '38', color: 'negro', sku: 'B', units: 1, location: null },
  ];
  show(item({ lines: lines.map((line) => ({ ...line, photo: null })) }));

  expect(screen.getByText(/^Sandalia/).className).toContain('truncate');
  expect(screen.getByText('37 · beige · +1 par')).toBeInTheDocument();
  expect(screen.getByText('Estante B-3')).toBeInTheDocument();
});

it('DB Phone with the wrong clock — «Hoy 15:00» y «Salió hace 3 h» salen de la hora del servidor', () => {
  const sentAt = new Date(NOW - 3 * 3_600_000).toISOString();
  show(item({ deliveryMode: 'PICKUP', pickupAt: SERVER_NOW }));
  expect(screen.getByText('Hoy 15:00')).toBeInTheDocument();
  cleanup();

  show(item({ deliveryMode: 'DELIVERY', deliveryStatus: 'SENT', sentAt }));

  expect(screen.getByText('Salió hace 3 h')).toBeInTheDocument();
});

it('DB Prepare with one tap — mientras guarda dice «Guardando…» y el botón no acepta otro toque', () => {
  const onStep = show(item(), { flying: true });

  const button = screen.getByRole('button', { name: 'Guardando…' });
  fireEvent.click(button);

  expect(button).toHaveAttribute('aria-disabled', 'true');
  expect(button).not.toBeDisabled();
  expect(onStep).not.toHaveBeenCalled();
});

it('DB Double tap does not reach the next card — con la columna bloqueada el botón no hace nada ni se apaga', () => {
  const onStep = show(item(), { locked: true });

  const button = screen.getByRole('button', { name: 'Listo' });
  fireEvent.click(button);

  expect(button).toHaveAttribute('aria-disabled', 'true');
  expect(button).not.toBeDisabled();
  expect(onStep).not.toHaveBeenCalled();
});

it('DB Request that never answers — la tarjeta dice «No se pudo guardar» y ofrece «Reintentar»', () => {
  const onStep = show(item(), { failure: SAVE_FAILURE });

  expect(screen.getByText('No se pudo guardar. Revisa la conexión')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));

  expect(onStep).toHaveBeenCalledWith(expect.objectContaining({ id: ID_A }), 'prepared');
});

it('DB What needs attention is one tap away — el motivo del aviso va en palabras y en su propia línea', () => {
  show(item({ deliveryStatus: 'PREPARED', pickupAt: SERVER_NOW, alert: 'PICKUP_MISSED' }));

  expect(screen.getByText('No vino a su cita')).toBeInTheDocument();
});

it("DB The board looks balanced on the team's phones — la tarjeta se llama por su código", () => {
  show(item());

  const link = screen.getByRole('link', { name: 'A-0012' });
  expect(screen.getByRole('article')).toHaveAttribute('aria-labelledby', link.id);
  expect(screen.getByRole('button', { name: 'Listo' })).toHaveAttribute('aria-describedby', link.id);
});

it('DB Double tap does not reach the next card — solo baja de tono el botón que guarda, no el bloqueado', () => {
  show(item(), { locked: true });
  expect(screen.getByRole('button', { name: 'Listo' })).not.toHaveAttribute('aria-busy');
  cleanup();

  show(item(), { flying: true });

  expect(screen.getByRole('button', { name: 'Guardando…' })).toHaveAttribute('aria-busy', 'true');
});
