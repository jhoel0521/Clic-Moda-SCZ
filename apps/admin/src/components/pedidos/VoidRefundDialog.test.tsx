import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { RestockState } from '../../lib/orders';
import { closedOrder, doneRefund, MOCASSIN, pageApi, pairRefund, route, twoPairs, voidRefund } from './order-fixtures';
import { click, posts, show } from './order-kit';
import { stockTexts } from './VoidRefundDialog';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const VOID = route('refunds/1/void');
const sheet = () => within(screen.getByRole('dialog', { name: 'No hay nada que devolver' }));
const confirm = () => fireEvent.click(sheet().getByRole('button', { name: 'Sí, no hay nada que devolver' }));
const write = (text: string) =>
  fireEvent.change(sheet().getByLabelText('¿Por qué no hay nada que devolver?'), { target: { value: text } });

// Un pedido entregado con el mocasín devuelto; `state` es su ingreso, o nulo si no vuelve a la venta.
const pairOut = (state: RestockState | null) =>
  twoPairs({
    deliveryStatus: 'DELIVERED',
    deliveredAt: '2026-12-15T19:00:00Z',
    lines: [twoPairs().lines[0]!, { ...MOCASSIN, outUnits: 1 }],
    refunds: [pairRefund({ afterDelivery: true, lines: [{ lineNo: 2, units: 1, restock: state !== null, state }] })],
  });

async function openSheet() {
  await click('No hay nada que devolver');
  return sheet();
}

it('AO Remove without a reason — sin motivo dice «Escribe por qué, en 300 letras o menos.» y no envía nada', async () => {
  const calls = pageApi(closedOrder());
  show();

  await openSheet();
  confirm();

  expect(await sheet().findByText('Escribe por qué, en 300 letras o menos.')).toBeInTheDocument();
  expect(posts(calls)).toHaveLength(0);
});

it('Quitar con su motivo — con el motivo la quita, con su `key`, y el bloque dice «No había nada que devolver»', async () => {
  const calls = pageApi(closedOrder(), { [VOID]: closedOrder({ refunds: [voidRefund()] }) });
  show();

  await openSheet();
  write('El pago era de otro pedido');
  confirm();

  expect(await screen.findByText('No había nada que devolver')).toBeInTheDocument();
  expect(posts(calls)[0]?.body).toEqual({ note: 'El pago era de otro pedido', key: expect.any(String) });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('AO Pair already back on sale — dice que el par vuelve al pedido y que lo descuente, con enlace a Inventario', async () => {
  pageApi(pairOut('APPLIED'));
  show();

  const found = await openSheet();

  expect(found.getByText(/Ya se sumó a/).textContent).toBe(
    'El par vuelve al pedido. Ya se sumó a Inventario: descuéntalo ahí.'
  );
  expect(found.getByRole('link', { name: 'Inventario' })).toHaveAttribute('href', '/productos');
});

it('AO Pair still being added — el ingreso en curso pide esperar un minuto y revisar', async () => {
  pageApi(pairOut('PENDING'));
  show();

  const found = await openSheet();

  expect(found.getByText(/Todavía se está sumando/).textContent).toBe(
    'El par vuelve al pedido. Todavía se está sumando a Inventario: espera un minuto, revisa que esté y descuéntalo ahí.'
  );
});

it('AO Pair not added — el ingreso que no llegó pide descontarlo solo si alguien lo sumó a mano', async () => {
  pageApi(pairOut('FAILED'));
  show();

  const found = await openSheet();

  expect(found.getByText(/No llegó a/).textContent).toBe(
    'El par vuelve al pedido. No llegó a Inventario: si alguien lo sumó a mano, descuéntalo ahí.'
  );
});

it('una devolución que no es de pares no habla de Inventario; una de pares sin «Vuelve a la venta» solo dice que vuelve', () => {
  expect(stockTexts(doneRefund())).toEqual([]);
  expect(stockTexts(pairRefund())).toEqual(['El par vuelve al pedido.']);
});

it('AO Already given back — 409 y quedó DONE: la hoja se cierra y la página pide corregir primero', async () => {
  let sent = false;
  const conflict = { status: 409, body: { error: 'ORDER_REFUND_CONFLICT', message: 'Conflicto' } };
  const get = () => (sent ? closedOrder({ refunds: [doneRefund()] }) : closedOrder());
  pageApi(get, { [VOID]: () => ((sent = true), conflict) });
  show();

  await openSheet();
  write('Ya estaba devuelto');
  confirm();

  expect(await screen.findByText('Ya está registrada como devuelta: primero toca «Corregir».')).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('Quitar el par de un pedido que ya salió: la página dice que hay que devolver su dinero', async () => {
  let sent = false;
  const conflict = { status: 409, body: { error: 'ORDER_TRANSITION_CONFLICT', message: 'Conflicto' } };
  const before = closedOrder({ deliveryStatus: 'PENDING', refunds: [pairRefund()] });
  pageApi(() => (sent ? { ...before, deliveryStatus: 'SENT' } : before), { [VOID]: () => ((sent = true), conflict) });
  show();

  await openSheet();
  write('Apareció el par');
  confirm();

  expect(
    await screen.findByText('Ese pedido ya no puede recibir el par: hay que devolver su dinero.')
  ).toBeInTheDocument();
});
