import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import AlertStrip from './AlertStrip';

afterEach(cleanup);

it('DB What needs attention is one tap away — con 2 avisos dice «2 necesitan atención»', () => {
  const onToggle = vi.fn();
  render(<AlertStrip count={2} active={false} onToggle={onToggle} />);

  fireEvent.click(screen.getByRole('button', { name: /2 necesitan atención/ }));

  expect(onToggle).toHaveBeenCalledTimes(1);
});

it('DB See only the troubled ones — activa, dice cómo volver a ver todos', () => {
  render(<AlertStrip count={2} active onToggle={vi.fn()} />);

  expect(screen.getByRole('button', { pressed: true })).toHaveTextContent('Ver todos');
});

it('DB Only one — con un solo aviso dice «1 necesita atención»', () => {
  render(<AlertStrip count={1} active={false} onToggle={vi.fn()} />);

  expect(screen.getByText('1 necesita atención')).toBeInTheDocument();
});

it('DB Nothing wrong — sin avisos la franja no aparece ni ocupa lugar', () => {
  const { container } = render(<AlertStrip count={0} active={false} onToggle={vi.fn()} />);

  expect(container).toBeEmptyDOMElement();
});

it('DB What needs attention is one tap away — entre el aviso y «Ver» hay un espacio', () => {
  render(<AlertStrip count={2} active={false} onToggle={vi.fn()} />);

  expect(screen.getByRole('button').textContent).toBe('2 necesitan atención Ver');
});
