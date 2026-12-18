import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { Order } from '../../lib/orders';
import type { Refund } from '../../lib/refunds';
import {
  closedOrder,
  DONE_AT,
  doneRefund,
  HISTORY,
  line,
  MOCASSIN,
  order,
  pageApi,
  pairRefund,
  refund,
  route,
  VOIDED_AT,
  voidRefund,
} from './order-fixtures';
import { click, posts, show } from './order-kit';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const block = async () => within(await screen.findByRole('region', { name: 'Devolución' }));
const REOPEN = route('refunds/1/reopen');
// Cerrado con devolución después de apartar el mocasín: dos devoluciones vivas.
const bothRefunds = (pair: Refund): Order =>
  closedOrder({ totalCents: 48000, lines: [line(), { ...MOCASSIN, outUnits: 1 }], refunds: [refund(), pair] });
const PAIR_LINE = [{ lineNo: 2, units: 1, restock: false, state: null }];

it('AO Closed order — el bloque dice «Por devolver Bs 280,00», el motivo con su fecha y «Registrar devolución»', async () => {
  pageApi(closedOrder());
  show();

  const refunds = await block();

  expect(refunds.getByText('Por devolver Bs 280,00')).toBeInTheDocument();
  expect(refunds.getByText('Pedido cerrado, desde el 17/12')).toBeInTheDocument();
  expect(refunds.getByRole('button', { name: 'Registrar devolución' })).toHaveClass('bg-action');
  expect(refunds.getByRole('button', { name: 'No hay nada que devolver' })).toBeInTheDocument();
});

it('AO Given back with less — dice lo devuelto de cuánto, el medio, la fecha y la nota', async () => {
  const less = doneRefund({ returnedCents: 25000, doneNote: 'Pagó 250 por la rebaja' });
  pageApi(closedOrder({ refunds: [less] }));
  show();

  const refunds = await block();

  expect(refunds.getByText('Devuelto Bs 250,00 de Bs 280,00 por QR')).toBeInTheDocument();
  expect(refunds.getByText('Pedido cerrado, el 17/12')).toBeInTheDocument();
  expect(refunds.getByText('Pagó 250 por la rebaja')).toBeInTheDocument();
  expect(refunds.getByRole('button', { name: 'Corregir' })).toBeInTheDocument();
});

it('AO Cancelled order — un cancelado con el pago anotado muestra el bloque y lee el historial', async () => {
  const cancelled = order({ status: 'CANCELLED', paymentClaimedAt: '2026-12-16T10:00:00Z' });
  const history = { items: [{ kind: 'REFUND_DUE', detail: 'UNUSED 28000', at: '2026-12-17T14:00:00Z', by: 'Ana' }] };
  pageApi({ ...cancelled, refunds: [refund({ kind: 'UNUSED' })] }, { [HISTORY]: history });
  show();

  expect((await block()).getByText('Pagó un pedido cancelado, desde el 17/12')).toBeInTheDocument();
  expect(await screen.findByText('Por devolver Bs 280,00: Pago de un pedido cerrado')).toBeInTheDocument();
});

it('AO Ask for her QR — «Pedirle su QR» abre el chat con el texto escrito, sin enviarlo', async () => {
  pageApi(closedOrder());
  show();

  const link = (await block()).getByRole('link', { name: /Pedirle su QR/ });

  const text = encodeURIComponent(
    'Hola Ana, te escribimos por tu pedido A-0012. Para devolverte tu dinero, mándanos por aquí tu QR o dinos cómo prefieres recibirlo.'
  );
  expect(link).toHaveAttribute('href', `https://wa.me/59171234567?text=${text}`);
  expect(link).toHaveAttribute('target', '_blank');
});

it('AO Two refunds at once — dos tarjetas con su motivo y su monto, un solo QR y la principal en la más antigua', async () => {
  const pair = pairRefund({ no: 2, openedAt: '2026-12-17T15:00:00Z' });
  pageApi(bothRefunds(pair));
  show();

  const refunds = await block();

  expect(refunds.getByRole('heading', { name: 'Pedido cerrado' })).toBeInTheDocument();
  expect(refunds.getByRole('heading', { name: 'Mocasín 37 café' })).toBeInTheDocument();
  expect(refunds.getByText('Por devolver Bs 200,00')).toBeInTheDocument();
  expect(refunds.getAllByRole('link', { name: /Pedirle su QR/ })).toHaveLength(1);
  const [first, second] = refunds.getAllByRole('button', { name: 'Registrar devolución' });
  expect([first?.className.includes('bg-action'), second?.className.includes('bg-action')]).toEqual([true, false]);
});

it('AO Two refunds at once — la hoja de registro nombra el motivo', async () => {
  const pair = pairRefund({ no: 2, openedAt: '2026-12-17T15:00:00Z' });
  pageApi(bothRefunds(pair));
  show();

  fireEvent.click((await screen.findAllByRole('button', { name: 'Registrar devolución' }))[1]!);

  expect(within(screen.getByRole('dialog')).getByText('Pedido A-0012 · Mocasín 37 café')).toBeInTheDocument();
});

it('AO Correct the method — «Corregir» vuelve a «Por devolver» sin preguntar, con la hora del registro', async () => {
  const calls = pageApi(closedOrder({ refunds: [doneRefund({ method: 'CASH' })] }), { [REOPEN]: closedOrder() });
  show();

  await click('Corregir');

  expect(await screen.findByRole('button', { name: 'Registrar devolución' })).toBeInTheDocument();
  expect((await block()).getByText('Por devolver Bs 280,00')).toBeInTheDocument();
  expect(posts(calls)).toEqual([expect.objectContaining({ body: { at: DONE_AT } })]);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('RefundSection: un fallo de «Corregir» se ve dentro del bloque', async () => {
  pageApi(closedOrder({ refunds: [doneRefund()] }), { [REOPEN]: { status: 500, body: { message: 'Algo falló' } } });
  show();

  await click('Corregir');

  expect(await (await block()).findByText('Algo falló')).toBeInTheDocument();
});

it('AO Removed the only refund — dice «No había nada que devolver» con el motivo y ofrece «Corregir»', async () => {
  const calls = pageApi(closedOrder({ refunds: [voidRefund()] }), { [REOPEN]: closedOrder() });
  show();

  const refunds = await block();
  expect(refunds.getByText('No había nada que devolver')).toBeInTheDocument();
  expect(refunds.getByText('El pago era de otro pedido')).toBeInTheDocument();
  fireEvent.click(refunds.getByRole('button', { name: 'Corregir' }));

  expect(await screen.findByRole('button', { name: 'Registrar devolución' })).toBeInTheDocument();
  expect(posts(calls)[0]?.body).toEqual({ at: VOIDED_AT });
});

it('AO Removed refund with the case open — la UNUSED quitada sigue con «Corregir» junto a la EXTRA devuelta', async () => {
  const refunds = [voidRefund({ kind: 'UNUSED' }), doneRefund({ no: 2, kind: 'EXTRA', note: 'Pagó otra vez' })];
  pageApi(order({ status: 'CANCELLED', attentionReason: 'PAYMENT_ON_CLOSED_ORDER', refunds }));
  show();

  const found = await block();

  expect(found.getByRole('heading', { name: 'Pagó un pedido cancelado' })).toBeInTheDocument();
  expect(found.getByText('No había nada que devolver')).toBeInTheDocument();
  expect(found.getAllByRole('button', { name: 'Corregir' })).toHaveLength(2);
});

it('AO Only refund was a pair — una de pares quitada dice «No había nada que devolver» sin «Corregir»', async () => {
  const delivered = { deliveryStatus: 'DELIVERED' as const, deliveredAt: '2026-12-15T19:00:00Z' };
  pageApi(order({ ...delivered, lines: [MOCASSIN], refunds: [voidRefund({ kind: 'PAIRS', lines: PAIR_LINE })] }));
  show();

  const refunds = await block();

  expect(refunds.getByText('No había nada que devolver')).toBeInTheDocument();
  expect(refunds.queryByRole('button', { name: 'Corregir' })).not.toBeInTheDocument();
});

it('AO Dispatch reads a refund — Despacho ve el motivo, el monto y la nota, sin ningún botón de la devolución', async () => {
  const extra = refund({ kind: 'EXTRA', note: 'Pagó dos veces' });
  pageApi(order({ refunds: [extra] }));
  show(false);

  const refunds = await block();

  expect(refunds.getByText('Por devolver Bs 280,00')).toBeInTheDocument();
  expect(refunds.getByText('Pagó dos veces, desde el 17/12')).toBeInTheDocument();
  expect(refunds.queryByRole('button')).not.toBeInTheDocument();
  expect(refunds.queryByRole('link', { name: /Pedirle su QR/ })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Anotar dinero por devolver' })).not.toBeInTheDocument();
});

it('AO Refund windows — cada botón abre su ventana sobre la página; ver la devolución no abre ninguna', async () => {
  pageApi(closedOrder());
  show();
  await block();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

  for (const name of ['Registrar devolución', 'No hay nada que devolver', 'Anotar dinero por devolver']) {
    await click(name);
    const sheet = screen.getByRole('dialog', { name });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Volver' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  }
});

it('AO The order page has a refund block — un pedido sin devoluciones no tiene el bloque', async () => {
  pageApi(order());
  show();

  expect(await screen.findByText('Sandalia Mia')).toBeInTheDocument();
  expect(screen.queryByRole('region', { name: 'Devolución' })).not.toBeInTheDocument();
});
