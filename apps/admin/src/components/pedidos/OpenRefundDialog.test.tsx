import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { Order } from '../../lib/orders';
import {
  closedOrder,
  delivered,
  line,
  MOCASSIN,
  order,
  pageApi,
  pairRefund,
  prepared,
  refund,
  route,
  sent,
  twoPairs,
  voidRefund,
} from './order-fixtures';
import { click, posts, show } from './order-kit';
import {
  ALL_PAIRS,
  CLOSED_ONLY,
  extraOnlyReason,
  ONLY_PAIR,
  openBody,
  openSummary,
  pairNotices,
  ROAD_ONLY,
  type OpenDraft,
} from './OpenRefundDialog';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const OPEN = route('refunds');
const sheet = () => within(screen.getByRole('dialog', { name: 'Anotar dinero por devolver' }));
const draft = (over: Partial<OpenDraft> = {}): OpenDraft => ({
  kind: 'PAIRS',
  picked: {},
  restock: {},
  amount: '',
  note: '',
  ...over,
});

async function openSheet() {
  await click('Anotar dinero por devolver');
  return sheet();
}

const choosePairs = () => fireEvent.click(sheet().getByLabelText('Un par no sale o lo devolvió'));

it('AO One pair does not go — elige el mocasín: dice cuánto y con cuántos sale, y el bloque lo anota', async () => {
  const after = twoPairs({ lines: [line(), { ...MOCASSIN, outUnits: 1 }], refunds: [pairRefund()] });
  const calls = pageApi(twoPairs(), { [OPEN]: after });
  show();
  await openSheet();
  choosePairs();
  fireEvent.click(sheet().getByRole('checkbox', { name: 'Mocasín 37 café' }));

  expect(sheet().getByText('Hay que devolverle Bs 200,00 a Ana. El pedido sale con 1 par.')).toBeInTheDocument();
  fireEvent.click(sheet().getByRole('button', { name: 'Anotar Bs 200,00 por devolver' }));

  expect(await screen.findByText('Por devolver Bs 200,00')).toBeInTheDocument();
  expect(screen.getByText('No sale: va con devolución')).toBeInTheDocument();
  const lines = [{ lineNo: 2, units: 1, restock: false }];
  expect(posts(calls)[0]?.body).toEqual({ no: 1, kind: 'PAIRS', lines });
});

it('AO All the pairs before delivery — marca todos: dice que use «Cerrar con devolución» y no envía nada', async () => {
  const calls = pageApi(twoPairs());
  show();
  await openSheet();
  choosePairs();
  fireEvent.click(sheet().getByRole('checkbox', { name: 'Mocasín 37 café' }));
  fireEvent.click(sheet().getByRole('checkbox', { name: 'Sandalia Mia 37 beige' }));

  expect(sheet().getByText(ALL_PAIRS)).toBeInTheDocument();
  fireEvent.click(sheet().getByRole('button', { name: /^Anotar/ }));

  expect(posts(calls)).toHaveLength(0);
});

it('AO Single pair before delivery — «Otro motivo» como título, sin opciones, y que el único par va por el cierre', async () => {
  pageApi(order());
  show();

  const found = await openSheet();

  expect(found.getByRole('heading', { name: 'Otro motivo' })).toBeInTheDocument();
  expect(found.getByText(ONLY_PAIR)).toBeInTheDocument();
  expect(found.queryByRole('radio')).not.toBeInTheDocument();
});

it('AO On the road y Cancelled order with a payment — solo «Otro motivo», con su porqué', () => {
  expect(extraOnlyReason(sent({ lines: [line(), MOCASSIN] }))).toBe(ROAD_ONLY);
  expect(extraOnlyReason(order({ status: 'CANCELLED', paymentClaimedAt: '2026-12-16T10:00:00Z' }))).toBe(CLOSED_ONLY);
  expect(extraOnlyReason(order({ status: 'REJECTED', paymentClaimedAt: '2026-12-16T10:00:00Z' }))).toBe(CLOSED_ONLY);
  expect(extraOnlyReason(closedOrder({ lines: [line(), MOCASSIN] }))).toBe(CLOSED_ONLY);
  expect(extraOnlyReason(twoPairs())).toBeNull();
});

it('AO Returned after delivery — un entregado ofrece apartar su único par y no cambia de paso', () => {
  const done = delivered({ lines: [MOCASSIN] });
  const picked = draft({ picked: { 2: [1] }, restock: { 2: true } });

  expect(extraOnlyReason(done)).toBeNull();
  expect(openSummary(done, picked)).toBe(
    'Hay que devolverle Bs 200,00 a Ana. Ya recibió el pedido: no cambia de paso.'
  );
  expect(openBody(3, picked)).toEqual({ no: 3, kind: 'PAIRS', lines: [{ lineNo: 2, units: 1, restock: true }] });
  const empty = delivered({ lines: [{ ...MOCASSIN, outUnits: 1 }] });
  expect(extraOnlyReason(empty)).toBe('Aquí solo se anota dinero por otro motivo.');
});

it('AO Package already closed, Order still to be prepared y With an open problem — lo que se avisa al apartar', () => {
  const problem = { kind: 'PAIR_MISSING' as const, note: null, at: '2026-12-17T13:00:00Z' };

  expect(pairNotices(twoPairs())).toEqual(['Si el almacén ya lo está empacando, avísale.']);
  expect(pairNotices(prepared())).toEqual(['El pedido vuelve a Por preparar para sacar el par del paquete']);
  expect(pairNotices(twoPairs({ problem }))).toEqual([
    'Si el almacén ya lo está empacando, avísale.',
    'Después toca «Ya se resolvió» para que el almacén pueda seguir.',
  ]);
});

it('AO Paid twice — «Otro motivo» con Bs 280,00 y «Pagó dos veces»: el bloque lo dice con la nota', async () => {
  const after = twoPairs({ refunds: [refund({ kind: 'EXTRA', note: 'Pagó dos veces' })] });
  const calls = pageApi(twoPairs(), { [OPEN]: after });
  show();
  await openSheet();
  fireEvent.click(sheet().getByLabelText('Otro motivo'));
  fireEvent.change(sheet().getByLabelText('Monto (Bs)'), { target: { value: '280' } });
  fireEvent.change(sheet().getByLabelText('¿Por qué?'), { target: { value: 'Pagó dos veces' } });
  fireEvent.click(sheet().getByRole('button', { name: 'Anotar Bs 280,00 por devolver' }));

  expect(await screen.findByText('Pagó dos veces, desde el 17/12')).toBeInTheDocument();
  expect(posts(calls)[0]?.body).toEqual({ no: 1, kind: 'EXTRA', amountCents: 28000, note: 'Pagó dos veces' });
});

it('AO Line of two pairs — una casilla por par y un solo «Vuelve a la venta» para la línea', async () => {
  pageApi(twoPairs({ lines: [line({ units: 2, priceCents: 15000 }), MOCASSIN] }));
  show();
  await openSheet();
  choosePairs();

  expect(sheet().getByRole('checkbox', { name: 'Sandalia Mia 37 beige, 1 de 2' })).toBeInTheDocument();
  fireEvent.click(sheet().getByRole('checkbox', { name: 'Sandalia Mia 37 beige, 2 de 2' }));

  expect(sheet().getAllByLabelText('Vuelve a la venta')).toHaveLength(1);
});

it('AO Retry keeps its number — sin respuesta y con la lectura que ya trae la devolución, repite el mismo `no`', async () => {
  let tries = 0;
  const after = twoPairs({ refunds: [refund({ kind: 'EXTRA', note: 'x' })] });
  const reply = () => (++tries === 1 ? { status: 500, body: { message: 'Sin respuesta' } } : after);
  const calls = pageApi(() => (tries > 0 ? after : twoPairs()), { [OPEN]: reply });
  show();
  await openSheet();
  fireEvent.click(sheet().getByLabelText('Otro motivo'));
  fireEvent.change(sheet().getByLabelText('Monto (Bs)'), { target: { value: '10' } });
  fireEvent.change(sheet().getByLabelText('¿Por qué?'), { target: { value: 'x' } });
  fireEvent.click(sheet().getByRole('button', { name: /^Anotar/ }));
  await sheet().findByText('Sin respuesta');

  fireEvent.click(sheet().getByRole('button', { name: /^Anotar/ }));

  await screen.findByText('Dinero por devolver anotado');
  expect(posts(calls).map((call) => (call.body as { no: number }).no)).toEqual([1, 1]);
});

it('AO It had been removed meanwhile — 200 con la devolución quitada: la hoja se cierra y la página lo dice', async () => {
  const removed = twoPairs({ refunds: [voidRefund({ kind: 'PAIRS', lines: [] })] });
  pageApi(twoPairs(), { [OPEN]: removed });
  show();
  await openSheet();
  fireEvent.click(sheet().getByLabelText('Otro motivo'));
  fireEvent.change(sheet().getByLabelText('Monto (Bs)'), { target: { value: '10' } });
  fireEvent.change(sheet().getByLabelText('¿Por qué?'), { target: { value: 'x' } });
  fireEvent.click(sheet().getByRole('button', { name: /^Anotar/ }));

  expect(await screen.findByText('Esa devolución ya se había quitado.')).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('AO End of the page — al final, «Anotar dinero por devolver» y debajo «Cerrar con devolución»', async () => {
  pageApi(order());
  show();

  const note = await screen.findByRole('button', { name: 'Anotar dinero por devolver' });
  const close = screen.getByRole('button', { name: 'Cerrar con devolución' });

  expect(note.compareDocumentPosition(close) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it('AO Delivered with a returned pair — no ofrece «Volver a…»; si la devolución se quita, lo ofrece otra vez', async () => {
  const late = pairRefund({ afterDelivery: true });
  const withPair = (value: Order['refunds']) => delivered({ lines: [line(), MOCASSIN], refunds: value });
  pageApi(withPair([late]));
  show();
  await screen.findByText('Por devolver Bs 200,00');
  expect(screen.queryByRole('button', { name: /^Volver a/ })).not.toBeInTheDocument();
  cleanup();

  pageApi(withPair([{ ...late, status: 'VOID', voidNote: 'x', voidedAt: '2026-12-17T17:00:00Z' }]));
  show();

  expect(await screen.findByRole('button', { name: 'Volver a Listo' })).toBeInTheDocument();
});
