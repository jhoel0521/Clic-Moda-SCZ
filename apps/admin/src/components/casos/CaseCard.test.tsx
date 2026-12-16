import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { caseCard, heldCard, minutesBefore, SERVER_NOW } from '../../test/cases-fixtures';
import CaseCard, { type CardProps } from './CaseCard';

afterEach(cleanup);

function show(card: CardProps['card'], over: Partial<CardProps> = {}) {
  const handlers = { onTake: vi.fn(), onConfirm: vi.fn(), onOpen: vi.fn() };
  render(<CaseCard card={card} serverNow={SERVER_NOW} viewerId="me" canConfirm busy={false} {...handlers} {...over} />);
  return handlers;
}

it('CB Handed-off card — muestra el nombre, el WhatsApp agrupado, el motivo, «Sin tomar» y la espera', () => {
  show(caseCard());

  expect(screen.getByRole('heading', { level: 3, name: 'Ana' })).toBeInTheDocument();
  expect(screen.getByText('+591 7123 4567')).toBeInTheDocument();
  expect(screen.getByText('Pidió hablar con una persona')).toBeInTheDocument();
  expect(screen.getByText('Sin tomar')).toBeInTheDocument();
  const time = screen.getByText('Esperando hace 1 min');
  expect(time.tagName).toBe('TIME');
  expect(time).toHaveAttribute('title', '10:41');
});

it('sin nombre, el título es el WhatsApp agrupado y no se repite', () => {
  show(caseCard({ contactName: null }));

  expect(screen.getAllByText('+591 7123 4567')).toHaveLength(1);
});

it('CB Five minutes without taking — el borde de aviso lleva texto e icono, no solo color', () => {
  show(caseCard({ waitingSince: minutesBefore(5) }));

  const late = screen.getByText('Sin tomar hace 5 min');
  expect(late.closest('p')?.querySelector('svg')).not.toBeNull();
  expect(late.closest('article')).toHaveClass('border-warning');
});

it('una acción principal por tarjeta: «Tomar» en «Espera», y «Abrir» siempre', () => {
  const { onTake, onOpen } = show(caseCard());

  fireEvent.click(screen.getByRole('button', { name: 'Tomar el caso de Ana' }));
  fireEvent.click(screen.getByRole('button', { name: 'Abrir el caso de Ana' }));

  expect(onTake).toHaveBeenCalledOnce();
  expect(onOpen).toHaveBeenCalledOnce();
  expect(screen.getAllByRole('button').filter((b) => b.className.includes('bg-action'))).toHaveLength(1);
});

it('en «Apartados» la principal es «Confirmar pago» y «Tomar» queda secundaria', () => {
  const { onConfirm } = show(heldCard());

  fireEvent.click(screen.getByRole('button', { name: 'Confirmar pago de A-0012' }));

  expect(onConfirm).toHaveBeenCalledWith(
    expect.objectContaining({ conversationId: 'c2' }),
    expect.objectContaining({ code: 'A-0012' })
  );
  expect(screen.getAllByRole('button').filter((b) => b.className.includes('bg-action'))).toHaveLength(1);
  expect(screen.getByRole('button', { name: 'Confirmar pago de A-0012' })).toHaveClass('bg-action');
});

it('quien ya tiene el caso no ve «Tomar»; un caso cerrado tampoco', () => {
  show(caseCard({ takenBy: { id: 'me', name: 'Ana' } }));
  expect(screen.queryByRole('button', { name: /Tomar/ })).not.toBeInTheDocument();
  cleanup();
  show(caseCard({ state: 'CLOSED', column: 'CLOSED' }));
  expect(screen.queryByRole('button', { name: /Tomar/ })).not.toBeInTheDocument();
});

it('mientras toma, el botón dice «Tomando…» y está desactivado', () => {
  show(caseCard(), { busy: true });

  const button = screen.getByRole('button', { name: 'Tomar el caso de Ana' });
  expect(button).toBeDisabled();
  expect(button).toHaveTextContent('Tomando…');
});

it('todos los controles miden 48 px o más de alto (min-h-12) y se separan 12 px', () => {
  show(heldCard());

  for (const button of screen.getAllByRole('button')) expect(button).toHaveClass('min-h-12');
  expect(screen.getAllByRole('button')[0]?.parentElement).toHaveClass('gap-3');
});

it('UX Five minutes without taking — la tarjeta marcada no repite «Sin tomar» y su única línea lleva el tiempo', () => {
  show(caseCard({ waitingSince: minutesBefore(5) }));

  expect(screen.queryByText('Sin tomar')).not.toBeInTheDocument();
  expect(screen.getByText('Sin tomar hace 5 min')).toBeInTheDocument();
});
