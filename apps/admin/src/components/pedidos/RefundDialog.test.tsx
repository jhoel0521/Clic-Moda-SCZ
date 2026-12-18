import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { FakeRequest } from '../../test/fake-api';
import { closedOrder, doneRefund, pageApi, refund, route, voidRefund } from './order-fixtures';
import { click, posts, show } from './order-kit';
import { AMOUNT_HINT, checkSettle, FIRST_SEND, settleBody } from './RefundDialog';
import { NETWORK } from './useOrderActions';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const DONE = route('refunds/1/done');
const conflict = { status: 409, body: { error: 'ORDER_REFUND_CONFLICT', message: 'Conflicto' } };
const sheet = () => within(screen.getByRole('dialog', { name: 'Registrar devolución' }));
const amount = () => sheet().getByLabelText('Monto (Bs)');
const confirm = () => fireEvent.click(sheet().getByRole('button', { name: /^Ya devolví/ }));
const keyOf = (call: FakeRequest | undefined) => (call?.body as { key?: string } | undefined)?.key;

async function openSheet() {
  await click('Registrar devolución');
  return sheet();
}

// La API del cierre por devolver; `after` es lo que se lee después de registrar.
function closedApi(done: unknown, after = closedOrder({ refunds: [doneRefund()] })) {
  let sent = false;
  const get = () => (sent ? after : closedOrder());
  return pageApi(get, {
    [DONE]: (request: FakeRequest) => ((sent = true), typeof done === 'function' ? done(request) : done),
  });
}

it('AO Register by QR — deja el monto, elige QR y «Ya devolví Bs 280,00»: el bloque dice «Devuelto» y el mensaje ofrece «Deshacer»', async () => {
  const calls = closedApi(closedOrder({ refunds: [doneRefund()] }));
  show();

  await openSheet();
  expect(amount()).toHaveValue('280,00');
  fireEvent.click(sheet().getByLabelText('QR'));
  confirm();

  expect(await screen.findByText('Devuelto Bs 280,00 por QR')).toBeInTheDocument();
  expect(screen.getByText('Devolución registrada')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Deshacer' })).toBeInTheDocument();
  expect(posts(calls)[0]?.body).toEqual({ amountCents: 28000, method: 'QR', key: expect.any(String) });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('AO Method not chosen — dice «Elige cómo lo devolviste.» y no envía nada', async () => {
  const calls = closedApi({});
  show();

  await openSheet();
  confirm();

  expect(await sheet().findByText('Elige cómo lo devolviste.')).toBeInTheDocument();
  expect(posts(calls)).toHaveLength(0);
});

it('AO Amount written with a comma — «250,50» o «250.50», con una nota, registran 25050 centavos', () => {
  const draft = { amount: '250,50', method: 'QR' as const, note: ' Rebaja ' };

  expect(checkSettle(draft, 28000)).toEqual({});
  expect(settleBody(draft, 'k')).toEqual({ amountCents: 25050, method: 'QR', note: 'Rebaja', key: 'k' });
  expect(settleBody({ ...draft, amount: '250.50' }, 'k').amountCents).toBe(25050);
});

it('Menos sin motivo — menos que el monto sin nota pide el porqué; más que el monto no vale', () => {
  expect(checkSettle({ amount: '250', method: 'QR', note: '' }, 28000)).toEqual({
    note: 'Escribe por qué, en 300 letras o menos.',
  });
  expect(checkSettle({ amount: '300', method: 'CASH', note: '' }, 28000)).toEqual({
    amountCents: 'Escribe un monto entre Bs 0,01 y lo que se debe.',
  });
});

it('AO Rebate or two parts — la hoja avisa que no envía nada y ayuda con la rebaja y las dos partes', async () => {
  closedApi({});
  show();

  const found = await openSheet();

  expect(found.getByText(FIRST_SEND)).toBeInTheDocument();
  expect(found.getByText(AMOUNT_HINT)).toBeInTheDocument();
  expect(found.getByText('No escribas cuentas ni teléfonos.')).toBeInTheDocument();
  expect(found.getByText('Pedido A-0012 · Pedido cerrado')).toBeInTheDocument();
});

it('AO Already registered — 409 y quedó DONE: la hoja se cierra y la página lo dice', async () => {
  closedApi(conflict);
  show();

  await openSheet();
  fireEvent.click(sheet().getByLabelText('QR'));
  confirm();

  const text =
    'Esta devolución ya estaba registrada. Si tú también devolviste el dinero, ella lo recibió dos veces: avisa al Gerente.';
  expect(await screen.findByText(text)).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('AO Corrected meanwhile — 409 y quedó DUE: la hoja se cierra y la página dice que alguien lo corrigió', async () => {
  closedApi(conflict, closedOrder());
  show();

  await openSheet();
  fireEvent.click(sheet().getByLabelText('Efectivo'));
  confirm();

  const text = 'Tu registro se guardó y alguien lo corrigió después. Mira cómo quedó antes de hacerlo otra vez.';
  expect(await screen.findByText(text)).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('Already removed — 409 y quedó VOID: la página dice que no hay nada que registrar', async () => {
  closedApi(conflict, closedOrder({ refunds: [voidRefund()] }));
  show();

  await openSheet();
  fireEvent.click(sheet().getByLabelText('QR'));
  confirm();

  expect(await screen.findByText('Esta devolución ya se quitó: no hay nada que registrar.')).toBeInTheDocument();
});

it('AO No connection — la hoja sigue abierta con lo escrito y dice que no se pudo guardar', async () => {
  closedApi({});
  show();
  await openSheet();
  fireEvent.change(amount(), { target: { value: '250' } });
  fireEvent.change(sheet().getByLabelText('Nota'), { target: { value: 'Rebaja' } });
  fireEvent.click(sheet().getByLabelText('QR'));
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fail')));

  confirm();

  expect(await sheet().findByText(NETWORK)).toBeInTheDocument();
  expect(amount()).toHaveValue('250');
  expect(sheet().getByLabelText('QR')).toBeChecked();
});

it('Un reintento repite la misma `key`; una hoja que se abre de nuevo trae otra', async () => {
  let tries = 0;
  const failOnce = () =>
    ++tries === 1 ? { status: 500, body: { message: 'Falló' } } : closedOrder({ refunds: [refund()] });
  const calls = closedApi(failOnce, closedOrder());
  show();
  await openSheet();
  fireEvent.click(sheet().getByLabelText('QR'));
  confirm();
  await sheet().findByText('Falló');

  confirm();
  await screen.findByText('Devolución registrada');
  await openSheet();
  fireEvent.click(sheet().getByLabelText('QR'));
  confirm();
  await waitFor(() => expect(posts(calls)).toHaveLength(3));

  const [first, again, other] = posts(calls).map(keyOf);
  expect(again).toBe(first);
  expect(other).toEqual(expect.any(String));
  expect(other).not.toBe(first);
});

it('Registrar: el monto lleva teclado decimal y «listo» en el teclado', async () => {
  closedApi({});
  show();

  await openSheet();

  expect(amount()).toHaveAttribute('inputmode', 'decimal');
  expect(amount()).toHaveAttribute('enterkeyhint', 'done');
});
