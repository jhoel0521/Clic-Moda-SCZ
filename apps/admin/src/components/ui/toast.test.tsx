import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { advance, flushEffects } from '../../test/clock';
import { EMPTY_TOASTS, toastReducer, ToastProvider, useToast, type ToastState } from './toast';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

type Show = ReturnType<typeof useToast>;

// Entrega a la prueba la función `show` del proveedor.
function mount(single: boolean): { show: Show } {
  const holder = { show: (() => undefined) as Show };
  function Grab() {
    holder.show = useToast();
    return null;
  }
  render(
    <ToastProvider single={single}>
      <Grab />
    </ToastProvider>
  );
  return holder;
}

const say = (holder: { show: Show }, ...args: Parameters<Show>) => act(() => holder.show(...args));

it('se porta como siempre: los mensajes se suman y cada uno se va a los 6 s', async () => {
  const holder = mount(false);

  say(holder, 'Producto guardado');
  say(holder, 'Cambio deshecho');
  expect(screen.getByText('Producto guardado')).toBeInTheDocument();
  expect(screen.getByText('Cambio deshecho')).toBeInTheDocument();

  await advance(5999);
  expect(screen.getByText('Producto guardado')).toBeInTheDocument();
  await advance(1);
  expect(screen.queryByText('Producto guardado')).not.toBeInTheDocument();
});

it('su botón acepta el toque enseguida y cierra el mensaje', async () => {
  const holder = mount(false);
  const undo = vi.fn();
  say(holder, 'Producto guardado', { label: 'Deshacer', onAction: undo });
  await flushEffects();

  fireEvent.click(screen.getByRole('button', { name: 'Deshacer' }));

  expect(undo).toHaveBeenCalledTimes(1);
  expect(screen.queryByText('Producto guardado')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Deshacer' })).not.toBeInTheDocument();
});

it('se queda mientras el puntero o el foco están encima', async () => {
  const holder = mount(false);
  say(holder, 'Producto guardado');
  const toast = screen.getByText('Producto guardado').parentElement as HTMLElement;

  fireEvent.pointerEnter(toast);
  await advance(20_000);
  expect(screen.getByText('Producto guardado')).toBeInTheDocument();

  fireEvent.pointerLeave(toast);
  await advance(6000);
  expect(screen.queryByText('Producto guardado')).not.toBeInTheDocument();
});

it('sin `tone` es de confirmación', () => {
  const holder = mount(false);
  say(holder, 'Producto guardado');

  expect(screen.getByText('Producto guardado').parentElement).toHaveAttribute('data-tone', 'done');
});

it('DB A step marked by mistake is undone — el nuevo reemplaza al anterior', async () => {
  const holder = mount(true);

  say(holder, 'A-0012 listo', { label: 'Deshacer', onAction: vi.fn() });
  say(holder, 'A-0013 listo', { label: 'Deshacer', onAction: vi.fn() });
  await flushEffects();

  expect(screen.queryByText('A-0012 listo')).not.toBeInTheDocument();
  expect(screen.getByText('A-0013 listo')).toBeInTheDocument();
  expect(screen.getAllByRole('button', { name: 'Deshacer' })).toHaveLength(1);
});

it('DB The message changes just before the tap — «Deshacer» no acepta toques los primeros 500 ms', async () => {
  const holder = mount(true);
  const undo = vi.fn();
  say(holder, 'A-0013 listo', { label: 'Deshacer', onAction: undo });
  await flushEffects();
  const button = screen.getByRole('button', { name: 'Deshacer' });

  fireEvent.click(button);
  expect(undo).not.toHaveBeenCalled();
  expect(button).toHaveAttribute('aria-disabled', 'true');
  expect(button).not.toBeDisabled();

  await advance(500);
  expect(button).not.toHaveAttribute('aria-disabled');
  fireEvent.click(button);
  expect(undo).toHaveBeenCalledTimes(1);
});

it('el que reemplaza empieza sus 500 ms desde cero', async () => {
  const holder = mount(true);
  say(holder, 'A-0012 listo', { label: 'Deshacer', onAction: vi.fn() });
  await advance(2000);
  const undo = vi.fn();

  say(holder, 'A-0013 listo', { label: 'Deshacer', onAction: undo });
  await flushEffects();
  fireEvent.click(screen.getByRole('button', { name: 'Deshacer' }));

  expect(undo).not.toHaveBeenCalled();
});

it('DB The message changes just before the tap — con el dedo encima el nuevo espera y entra al soltar', async () => {
  const holder = mount(true);
  say(holder, 'A-0012 listo');
  await flushEffects();
  const toast = screen.getByText('A-0012 listo').parentElement as HTMLElement;

  fireEvent.pointerEnter(toast);
  say(holder, 'A-0013 listo');
  expect(screen.getByText('A-0012 listo')).toBeInTheDocument();
  expect(screen.queryByText('A-0013 listo')).not.toBeInTheDocument();

  fireEvent.pointerLeave(toast);
  await flushEffects();
  expect(screen.queryByText('A-0012 listo')).not.toBeInTheDocument();
  expect(screen.getByText('A-0013 listo')).toBeInTheDocument();
});

it('con el foco encima también espera, y si esperan varios queda el último', async () => {
  const holder = mount(true);
  say(holder, 'A-0012 listo', { label: 'Deshacer', onAction: vi.fn() });
  await flushEffects();
  const button = screen.getByRole('button', { name: 'Deshacer' });

  fireEvent.focus(button);
  say(holder, 'A-0013 listo');
  say(holder, 'A-0014 listo');
  expect(screen.getByText('A-0012 listo')).toBeInTheDocument();

  fireEvent.blur(button);
  await flushEffects();
  expect(screen.queryByText('A-0013 listo')).not.toBeInTheDocument();
  expect(screen.getByText('A-0014 listo')).toBeInTheDocument();
});

it('dura lo mismo que hoy: 6 s', async () => {
  const holder = mount(true);
  say(holder, 'A-0012 listo');
  await advance(5999);
  expect(screen.getByText('A-0012 listo')).toBeInTheDocument();

  await advance(1);

  expect(screen.queryByText('A-0012 listo')).not.toBeInTheDocument();
});

it('tocar «Deshacer» con el dedo encima deja entrar al que esperaba', async () => {
  const holder = mount(true);
  say(holder, 'A-0012 listo', { label: 'Deshacer', onAction: vi.fn() });
  await advance(600);
  const toast = screen.getByText('A-0012 listo').parentElement as HTMLElement;
  fireEvent.pointerEnter(toast);
  say(holder, 'A-0013 listo');

  fireEvent.click(screen.getByRole('button', { name: 'Deshacer' }));
  await flushEffects();

  expect(screen.getByText('A-0013 listo')).toBeInTheDocument();
  expect(screen.queryByText('A-0012 listo')).not.toBeInTheDocument();
});

it('`tone` «warning» se marca en el mensaje', () => {
  const holder = mount(true);

  say(holder, '2 de 3 pedidos salieron', undefined, { tone: 'warning' });

  expect(screen.getByText('2 de 3 pedidos salieron').parentElement).toHaveAttribute('data-tone', 'warning');
});

const item = (id: number) => ({ id, text: `m${id}`, tone: 'done' as const });
const ids = (state: ToastState) => state.items.map((one) => one.id);

it('sin `single` suma; con `single` reemplaza', () => {
  const many = toastReducer(toastReducer(EMPTY_TOASTS, { type: 'show', item: item(1), single: false }), {
    type: 'show',
    item: item(2),
    single: false,
  });
  const one = toastReducer(toastReducer(EMPTY_TOASTS, { type: 'show', item: item(1), single: true }), {
    type: 'show',
    item: item(2),
    single: true,
  });

  expect(ids(many)).toEqual([1, 2]);
  expect(ids(one)).toEqual([2]);
});

it('sujetado, el nuevo espera (solo el último); al soltar pasa, y al cerrar el actual también', () => {
  let state = toastReducer(EMPTY_TOASTS, { type: 'show', item: item(1), single: true });
  state = toastReducer(state, { type: 'hold', held: true });
  state = toastReducer(state, { type: 'show', item: item(2), single: true });
  state = toastReducer(state, { type: 'show', item: item(3), single: true });
  expect([ids(state), state.waiting?.id]).toEqual([[1], 3]);

  expect(ids(toastReducer(state, { type: 'hold', held: false }))).toEqual([3]);
  expect(ids(toastReducer(state, { type: 'dismiss', id: 1 }))).toEqual([3]);
});
