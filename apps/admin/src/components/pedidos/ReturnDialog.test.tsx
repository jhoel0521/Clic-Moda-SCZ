import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { advance } from '../../test/clock';
import { chooseOption } from '../../test/select';
import { home, line, MOCASSIN, order, pageApi, pairRefund, route, sent, twoPairs } from './order-fixtures';
import { click, dialog, posts, show } from './order-kit';
import { backText, pairsBack } from './RestockNote';
import { moneyText, ON_THE_ROAD, returnBody, WARNING } from './ReturnDialog';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const RETURN = route('return');
const closed = (over = {}) =>
  order({ deliveryStatus: 'RETURNED', returnedAt: '2026-12-16T10:00:00Z', returnReason: 'NOT_DELIVERED', ...over });
const submit = () =>
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cerrar con devolución' }));

async function openReturn() {
  await click('Cerrar con devolución');
  return screen.getByRole('dialog', { name: 'Cerrar con devolución' });
}

it('Close with the pair back on sale: «No se pudo entregar» y su par — la ventana lo dice y la página muestra «Cerrado con devolución»', async () => {
  const calls = pageApi(order(), {
    [RETURN]: closed({ returnedLines: [1], restock: [{ lineNo: 1, state: 'PENDING' }] }),
  });
  show();

  await openReturn();
  expect(screen.getByText('Hay que devolverle Bs 280,00 a Ana. Escríbele para coordinarlo.')).toBeInTheDocument();
  await chooseOption('Motivo', 'No se pudo entregar');
  expect(screen.getByLabelText('Vuelve a la venta')).not.toBeChecked();
  fireEvent.click(screen.getByLabelText('Vuelve a la venta'));
  expect(screen.getByText('1 de 1 pares vuelve a la venta')).toBeInTheDocument();
  submit();

  expect(await screen.findByText('Registrándose…')).toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'Dónde está el pedido' })).toHaveTextContent('Cerrado con devolución');
  expect(posts(calls)[0]?.body).toEqual({ reason: 'NOT_DELIVERED', restockLines: [1] });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('Close from the road: en camino — no hay casillas y dice que ningún par vuelve a la venta', async () => {
  pageApi(sent());
  show();

  await openReturn();

  expect(screen.getByText(ON_THE_ROAD)).toBeInTheDocument();
  expect(ON_THE_ROAD).toBe(
    'Va en camino: ningún par vuelve a la venta. Si el par ya volvió, toca «Volver a Listo» y ciérralo desde ahí.'
  );
  expect(screen.queryByLabelText('Vuelve a la venta')).not.toBeInTheDocument();
});

it('Close from the road: el cuerpo manda restockLines vacío aunque haya líneas marcadas', () => {
  expect(returnBody(sent(), 'OTHER', ' roto ', [2, 1])).toEqual({ reason: 'OTHER', note: 'roto', restockLines: [] });
  expect(returnBody(order(), 'PAIR_DAMAGED', '', [2, 1])).toEqual({ reason: 'PAIR_DAMAGED', restockLines: [1, 2] });
});

it('Only part of a line is fine: una línea de 2 pares — la casilla dice que se marca solo si vuelven los 2', async () => {
  pageApi(order({ lines: [line({ units: 2, priceCents: 14000 })] }));
  show();

  await openReturn();

  expect(screen.getByText('Marca solo si vuelven los 2. Si vuelve uno, regístralo en Inventario')).toBeInTheDocument();
  // La pista va dentro de la etiqueta de la casilla: su nombre empieza por «Vuelve a la venta».
  fireEvent.click(screen.getByRole('checkbox', { name: /^Vuelve a la venta/ }));
  expect(screen.getByText('2 de 2 pares vuelven a la venta')).toBeInTheDocument();
});

it('Delivered meanwhile: Despacho entregó mientras la ventana estaba abierta — 409, la ventana se cierra y la página dice que ya se entregó', async () => {
  let done = false;
  const conflict = { status: 409, body: { code: 'ORDER_TRANSITION_CONFLICT', message: 'Conflicto' } };
  const gone = order({ deliveryStatus: 'DELIVERED', deliveredAt: '2026-12-15T19:00:00Z' });
  pageApi(() => (done ? gone : order()), { [RETURN]: () => ((done = true), conflict) });
  show();

  await openReturn();
  await chooseOption('Motivo', 'No se pudo entregar');
  submit();

  expect(await screen.findByText('Este pedido ya se entregó')).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('Closed meanwhile by someone else: otro motivo u otros pares — la ventana se cierra y la página dice lo que quedó', async () => {
  let done = false;
  const conflict = { status: 409, body: { code: 'ORDER_TRANSITION_CONFLICT', message: 'Conflicto' } };
  const other = closed({
    returnReason: 'PAIR_DAMAGED',
    returnedLines: [1],
    restock: [{ lineNo: 1, state: 'APPLIED' }],
  });
  pageApi(() => (done ? other : order()), { [RETURN]: () => ((done = true), conflict) });
  show();

  await openReturn();
  await chooseOption('Motivo', 'No se pudo entregar');
  submit();

  const text =
    'Ya lo cerró otra persona con otro motivo u otros pares. Quedó con «El par está dañado» y 1 de 1 pares vuelve a la venta.';
  expect(await screen.findByText(text)).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('Close with the pair back on sale: un error conserva lo elegido y la ventana sigue abierta', async () => {
  pageApi(order(), { [RETURN]: { status: 500, body: { message: 'No se pudo cerrar' } } });
  show();

  await openReturn();
  await chooseOption('Motivo', 'El par está dañado');
  fireEvent.click(screen.getByLabelText('Vuelve a la venta'));
  submit();

  expect(await within(screen.getByRole('dialog')).findByText('No se pudo cerrar')).toBeInTheDocument();
  expect(screen.getByLabelText('Vuelve a la venta')).toBeChecked();
  expect(screen.getByRole('combobox', { name: 'Motivo' })).toHaveTextContent('El par está dañado');
});

it('Close with the pair back on sale: sin motivo — pide elegirlo y no envía nada', async () => {
  const calls = pageApi(order());
  show();

  await openReturn();
  submit();

  expect(await screen.findByText('Elige el motivo')).toBeInTheDocument();
  expect(posts(calls)).toHaveLength(0);
});

it('Close with the pair back on sale: «Volver» cierra la ventana sin enviar nada', async () => {
  const calls = pageApi(order());
  show();

  await openReturn();
  fireEvent.click(dialog('Cerrar con devolución').getByRole('button', { name: 'Volver' }));

  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(posts(calls)).toHaveLength(0);
});

it('Close with the pair back on sale: Despacho no ve «Cerrar con devolución»', async () => {
  pageApi(order());
  show(false);

  expect(await screen.findByRole('region', { name: 'Entrega' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Cerrar con devolución' })).not.toBeInTheDocument();
});

it('Pair registered: pasa de «Registrándose…» a «Volvió a Inventario» sin recargar', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  let applied = false;
  const entry = (state: 'PENDING' | 'APPLIED') => closed({ returnedLines: [1], restock: [{ lineNo: 1, state }] });
  pageApi(() => entry(applied ? 'APPLIED' : 'PENDING'));
  show();
  expect(await screen.findByText('Registrándose…')).toBeInTheDocument();

  applied = true;
  await advance(15_000);

  expect(await screen.findByText('Volvió a Inventario')).toBeInTheDocument();
});

it('Pair not registered: el ingreso falló — lo dice con texto y enlaza a «Inventario»', async () => {
  pageApi(closed({ returnedLines: [1], restock: [{ lineNo: 1, state: 'FAILED' }] }));
  show();

  expect(await screen.findByText(/No volvió a Inventario\. Mira en/)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Inventario' })).toHaveAttribute('href', '/productos');
});

it('Pair not registered: un par sin marcar dice «No vuelve a la venta»', async () => {
  pageApi(closed({ returnedLines: [] }));
  show();

  expect(await screen.findByText('No vuelve a la venta')).toBeInTheDocument();
});

it('Texto de la devolución: pares en unidades, concordancia y el dinero por devolver', () => {
  const lines = [line({ lineNo: 1, units: 2 }), line({ lineNo: 2, units: 1 })];

  expect(pairsBack(lines, [1])).toEqual({ back: 2, total: 3 });
  expect(backText([line()], [1])).toBe('1 de 1 pares vuelve a la venta');
  expect(backText(lines, [1])).toBe('2 de 3 pares vuelven a la venta');
  expect(moneyText(home())).toBe('Hay que devolverle Bs 280,00 a Ana. Escríbele para coordinarlo.');
});

it('AO Money warning — la ventana dice que el dinero queda en «Por devolver» y que no se deshace', async () => {
  pageApi(order());
  show();

  const found = within(await openReturn());

  expect(found.getByText(WARNING)).toBeInTheDocument();
  expect(WARNING).toBe('El dinero queda en «Por devolver» hasta que alguien lo registre. Esto no se puede deshacer.');
});

it('AO Close after taking one pair out — solo el par que queda, con su precio en el dinero por devolver', async () => {
  const left = twoPairs({ lines: [line(), { ...MOCASSIN, outUnits: 1 }], refunds: [pairRefund()] });
  pageApi(left);
  show();

  const found = within(await openReturn());

  expect(found.getByText('Hay que devolverle Bs 280,00 a Ana. Escríbele para coordinarlo.')).toBeInTheDocument();
  expect(found.getAllByLabelText('Vuelve a la venta')).toHaveLength(1);
  expect(found.queryByText(/Mocasín/)).not.toBeInTheDocument();
  fireEvent.click(found.getByLabelText('Vuelve a la venta'));
  expect(found.getByText('1 de 1 pares vuelve a la venta')).toBeInTheDocument();
});

it('Close after taking one pair out — en una línea de 2 con 1 apartado, cuenta el que queda', () => {
  const half = [line({ units: 2, priceCents: 15000, outUnits: 1 })];

  expect(backText(half, [1])).toBe('1 de 1 pares vuelve a la venta');
  expect(moneyText(order({ lines: half }))).toBe('Hay que devolverle Bs 150,00 a Ana. Escríbele para coordinarlo.');
});
