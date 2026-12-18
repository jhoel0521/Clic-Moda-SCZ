import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { advance } from '../../test/clock';
import { fakeApi, type FakeRequest } from '../../test/fake-api';
import { delivered, home, ID, line, order, pageApi, prepared, reserved, route, sent } from './order-fixtures';
import OrderPage from './OrderPage';
import { NETWORK } from './useOrderActions';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const show = (canOperate = true) => render(<OrderPage id={ID} canOperate={canOperate} />);
const posts = (calls: FakeRequest[]) => calls.filter((call) => call.method !== 'GET');
const dialog = (name: string) => within(screen.getByRole('dialog', { name }));
const click = async (name: string | RegExp) => fireEvent.click(await screen.findByRole('button', { name }));
const PAY = route('confirm-payment');

async function confirmPayment() {
  await click('Confirmar pago');
  fireEvent.click(dialog('Confirmar pago').getByRole('button', { name: 'Confirmar pago' }));
}

it('Página del pedido: un id que no es uuid — dice que no lo encontró sin llamar a la API', () => {
  const calls = fakeApi({});
  render(<OrderPage id="o12" canOperate />);

  expect(screen.getByText('No encontramos este pedido')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Pedidos' })).toBeInTheDocument();
  expect(calls).toHaveLength(0);
});

it('Dispatch opens an unpaid order: la API responde 404 — lee «No encontramos este pedido» con el enlace a «Pedidos»', async () => {
  fakeApi({});
  show();

  expect(await screen.findByText('No encontramos este pedido')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Pedidos' })).toHaveAttribute('href', '/pedidos');
});

it('Página del pedido: sin red — dice el error y «Reintentar» vuelve a leer', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fail')));
  show();

  expect(await screen.findByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: '‹ Pedidos' })).toBeInTheDocument();
});

it('Página del pedido: pedido con una línea — muestra producto, talla, color, unidades y precio', async () => {
  pageApi(order());
  show();

  expect(await screen.findByText('Sandalia Mia')).toBeInTheDocument();
  expect(screen.getByText('Talla 37 · beige · 1 par')).toBeInTheDocument();
  expect(screen.getAllByText('Bs 280,00')).toHaveLength(2);
});

it('Página del pedido: línea sin descripción — muestra solo las unidades, sin «null»', async () => {
  pageApi(order({ lines: [line({ productName: 'S-37', size: null, color: null })] }));
  show();

  expect(await screen.findByText('1 par')).toBeInTheDocument();
  expect(screen.queryByText(/null/)).not.toBeInTheDocument();
});

it('Página del pedido: abrir el chat — enlace a wa.me en otra pestaña con la indicación al lado', async () => {
  pageApi(order());
  show();

  const link = await screen.findByRole('link', { name: /Abrir chat/ });

  const text = encodeURIComponent('Hola Ana, te escribimos por tu pedido A-0012');
  expect(link).toHaveAttribute('href', `https://wa.me/59171234567?text=${text}`);
  expect(link).toHaveAttribute('target', '_blank');
  expect(link).toHaveAttribute('rel', 'noreferrer');
  expect(screen.getByText('Escríbele solo si ella te escribió primero')).toBeInTheDocument();
});

it('Página del pedido: pago confirmado al instante — 200 con Pagado, sin «Confirmando…»', async () => {
  pageApi(reserved(), { [PAY]: order() });
  show();

  await confirmPayment();

  expect(await screen.findByText('Pagado')).toBeInTheDocument();
  expect(screen.queryByText('Confirmando…')).not.toBeInTheDocument();
});

it('Página del pedido: confirmar un pedido apartado — el diálogo muestra código y total; 202 y después Pagado', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  let paid = false;
  pageApi(() => (paid ? order() : reserved()), { [PAY]: { status: 202, body: reserved({ status: 'CONFIRMING' }) } });
  show();

  await click('Confirmar pago');
  expect(dialog('Confirmar pago').getByText('A-0012')).toBeInTheDocument();
  expect(dialog('Confirmar pago').getByText('Bs 280,00')).toBeInTheDocument();
  fireEvent.click(dialog('Confirmar pago').getByRole('button', { name: 'Confirmar pago' }));
  expect(await screen.findByText('Confirmando…')).toBeInTheDocument();
  paid = true;
  await advance(2000);

  expect(await screen.findByText('Pagado')).toBeInTheDocument();
});

it('Página del pedido: sigue confirmando a los 30 s — deja de leer cada 2 s y lo dice', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  let sentPay = false;
  const calls = pageApi(() => (sentPay ? reserved({ status: 'CONFIRMING' }) : reserved()), {
    [PAY]: () => ((sentPay = true), { status: 202, body: reserved({ status: 'CONFIRMING' }) }),
  });
  show();

  await confirmPayment();
  await screen.findByText('Confirmando…');
  for (let i = 0; i < 15; i += 1) await advance(2000);

  expect(screen.getByText('Sigue confirmando; revisa en un momento')).toBeInTheDocument();
  const reads = calls.length;
  await advance(6000);
  expect(calls.length).toBe(reads);
});

it('Página del pedido: doble clic — se envía una sola petición', async () => {
  const calls = pageApi(reserved(), { [PAY]: order() });
  show();
  await click('Confirmar pago');
  const button = dialog('Confirmar pago').getByRole('button', { name: 'Confirmar pago' });

  fireEvent.click(button);
  fireEvent.click(button);

  expect(await screen.findByText('Pagado')).toBeInTheDocument();
  expect(posts(calls)).toHaveLength(1);
});

it('Página del pedido: pedido que ya no admite la acción — 409 vuelve a leer el pedido y explica', async () => {
  let reads = 0;
  const conflict = { status: 409, body: { code: 'ORDER_TRANSITION_CONFLICT', message: 'Conflicto' } };
  pageApi(() => (++reads > 1 ? order() : reserved()), { [PAY]: conflict });
  show();

  await confirmPayment();

  expect(await screen.findByText('Este pedido ya no admite esa acción')).toBeInTheDocument();
  expect(await screen.findByText('Pagado')).toBeInTheDocument();
});

it('Página del pedido: pago tardío sin stock — sigue vencido y dice que el pago quedó anotado', async () => {
  const claimed = { status: 'EXPIRED', paymentClaimedAt: '2026-12-10T10:30:00Z' } as const;
  const stuck = reserved({ ...claimed, attentionReason: 'LATE_PAYMENT_NO_STOCK' });
  pageApi(reserved(claimed), { [PAY]: stuck });
  show();

  await confirmPayment();

  expect(await screen.findByText('El pago quedó anotado, pero ya no hay stock de ese par')).toBeInTheDocument();
  expect(screen.getByText('Venció el apartado')).toBeInTheDocument();
});

it('Página del pedido: vencido con el pago anotado — lleva el aviso destacado', async () => {
  const claimed = { status: 'EXPIRED', paymentClaimedAt: '2026-12-10T10:30:00Z' } as const;
  pageApi(reserved({ ...claimed, attentionReason: 'EXPIRED_WITH_PAYMENT' }));
  show();

  expect(await screen.findByText(/Venció con el pago anotado\. Toca “Confirmar pago”/)).toBeInTheDocument();
});

it('Página del pedido: cancelar un pedido apartado — pide confirmación y muestra Cancelado', async () => {
  const calls = pageApi(reserved(), { [route('cancel')]: reserved({ status: 'CANCELLED' }) });
  show();

  await click('Cancelar pedido');
  fireEvent.click(dialog('Cancelar pedido').getByRole('button', { name: 'Cancelar pedido' }));

  expect(await screen.findByText('Cancelado')).toBeInTheDocument();
  expect(posts(calls)).toHaveLength(1);
});

it('Página del pedido: cancelar un apartado con el pago anotado — recuerda devolver el dinero', async () => {
  pageApi(reserved({ paymentClaimedAt: '2026-12-10T10:30:00Z', attentionReason: 'PAYMENT_TO_CONFIRM' }));
  show();

  await click('Cancelar pedido');

  const ask = dialog('Cancelar pedido');
  expect(
    ask.getByText('Devuelve el dinero a la clienta. Los pares sin vender vuelven a la venta.')
  ).toBeInTheDocument();
  expect(ask.queryByText(/Los vendidos no vuelven solos/)).not.toBeInTheDocument();
});

it('Página del pedido: cancelar un apartado sin pago anotado — el diálogo no lleva texto de devolución', async () => {
  pageApi(reserved());
  show();

  await click('Cancelar pedido');

  expect(dialog('Cancelar pedido').queryByText(/Devuelve el dinero/)).not.toBeInTheDocument();
});

const held = (over: Partial<ReturnType<typeof line>> = {}) =>
  reserved({
    status: 'CONFIRMING',
    attentionReason: 'SALE_NOT_APPLIED',
    paymentClaimedAt: '2026-12-10T10:30:00Z',
    lines: [line({ reservationStatus: 'FROZEN', ...over })],
  });

it('Página del pedido: venta fallida — avisa, ofrece «Cancelar pedido» y no «Confirmar pago»', async () => {
  pageApi(held({ saleFailed: true }));
  show();

  expect(
    await screen.findByText(/la venta no se pudo descontar del inventario\. No le des el par/)
  ).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Cancelar pedido' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Confirmar pago' })).not.toBeInTheDocument();
  expect(screen.queryByText('Confirmando…')).not.toBeInTheDocument();
});

it('Página del pedido: la venta se sigue intentando — muestra el aviso y no ofrece «Cancelar pedido»', async () => {
  pageApi(held({ salePending: true }));
  show();

  expect(await screen.findByText(/La venta se sigue intentando: no le des el par/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Cancelar pedido' })).not.toBeInTheDocument();
});

it('Página del pedido: confirmando sin motivo — dice que se está confirmando, sin acciones', async () => {
  pageApi(reserved({ status: 'CONFIRMING' }));
  show();

  expect(await screen.findByText('Pago recibido, lo estamos confirmando')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Confirmar pago|Cancelar pedido/ })).not.toBeInTheDocument();
});

it('Página del pedido: pedido pagado — no ofrece confirmar ni cancelar; ofrece cerrar con devolución', async () => {
  pageApi(order());
  show();

  expect(await screen.findByText('Pagado')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Confirmar pago|Cancelar pedido/ })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Cerrar con devolución' })).toBeInTheDocument();
});

it('Página del pedido: Despacho abre el pedido pagado — ve «Entrega», «Listo» y el chat, sin cancelar ni devolver', async () => {
  pageApi(order());
  show(false);

  expect(await screen.findByRole('region', { name: 'Entrega' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Listo' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /Abrir chat/ })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Confirmar pago|Cancelar pedido|Cerrar con devolución/ })).toBeNull();
});

it('Página del pedido: Despacho abre un pedido sin pagar — no ve «Entrega» ni «Confirmar pago»', async () => {
  pageApi(reserved());
  show(false);

  expect(await screen.findByText('Ana')).toBeInTheDocument();
  expect(screen.queryByRole('region', { name: 'Entrega' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Confirmar pago' })).not.toBeInTheDocument();
});

it('Página del pedido: pedido apartado — «Entrega» con la modalidad y «Cambiar»; la acción principal es el pago', async () => {
  pageApi(reserved());
  show();

  const block = within(await screen.findByRole('region', { name: 'Entrega' }));

  expect(block.getByText('Recojo')).toBeInTheDocument();
  expect(block.getByRole('button', { name: 'Cambiar' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Confirmar pago' })).toHaveClass('bg-action');
});

it('Página del pedido: pedido cancelado — no ofrece «Cambiar» en la entrega', async () => {
  pageApi(reserved({ status: 'CANCELLED' }));
  show();

  expect(await screen.findByText('Cancelado')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Cambiar' })).not.toBeInTheDocument();
});

it('Página del pedido: pedido pagado — la barra de acción es el único botón principal y lleva data-action-bar', async () => {
  pageApi(order());
  const { container } = show();

  const mark = await screen.findByRole('button', { name: 'Listo' });
  const primary = screen.getAllByRole('button').filter((item) => item.classList.contains('bg-action'));

  expect(primary).toEqual([mark]);
  expect(container.querySelector('[data-action-bar]')).toContainElement(mark);
});

it('Página del pedido: marcar Listo — avisa, anuncia el paso y el foco pasa a la acción siguiente', async () => {
  pageApi(order(), { [route('prepared')]: prepared() });
  show();

  await click('Listo');

  expect(await screen.findByText('A-0012 listo')).toBeInTheDocument();
  expect(screen.getByText('Pedido A-0012 listo')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Entregado' })).toHaveFocus();
});

it('Página del pedido: «Deshacer» — devuelve el paso con el `from` y el `at` del paso leído', async () => {
  const calls = pageApi(order(), { [route('prepared')]: prepared(), [route('step-back')]: order() });
  show();
  await click('Listo');

  const undo = await screen.findByRole('button', { name: 'Deshacer' });
  // El botón del mensaje no acepta toques los primeros 500 ms.
  await waitFor(() => expect(undo).not.toHaveAttribute('aria-disabled'));
  fireEvent.click(undo);

  // Lo dice solo el mensaje breve (ya es `role="status"`): una sola región lo anuncia.
  expect(await screen.findByText('A-0012 volvió a Por preparar')).toBeInTheDocument();
  expect(screen.getAllByText('A-0012 volvió a Por preparar')).toHaveLength(1);
  expect(posts(calls).at(-1)?.body).toEqual({ from: 'PREPARED', at: '2026-12-15T14:00:00Z' });
});

it('Página del pedido: «Volver a…» — nombra adónde vuelve un pedido en camino', async () => {
  pageApi(sent());
  show();

  expect(await screen.findByRole('button', { name: 'Volver a Listo' })).toBeInTheDocument();
});

it('Página del pedido: entregado — no pinta la barra de acción y el foco queda en los pasos', async () => {
  pageApi(prepared({ deliveryStatus: 'SENT', deliveryMode: 'DELIVERY', sentAt: '2026-12-15T15:00:00Z' }), {
    [route('delivered')]: delivered({ deliveryMode: 'DELIVERY' }),
  });
  const { container } = show();

  await click('Entregado');

  expect(await screen.findByText('A-0012 entregado')).toBeInTheDocument();
  expect(container.querySelector('[data-action-bar]')).toBeNull();
  expect(screen.getByRole('region', { name: 'Dónde está el pedido' })).toHaveFocus();
});

it('Página del pedido: sin dirección en Yango — la acción principal es «Agregar dirección de entrega»', async () => {
  pageApi(home());
  show();

  expect(await screen.findByRole('button', { name: 'Agregar dirección de entrega' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Listo' })).not.toBeInTheDocument();
});

it('Página del pedido: la acción falla por la red — dice el error con «Reintentar»', async () => {
  pageApi(order());
  show();
  await screen.findByRole('button', { name: 'Listo' });
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fail')));

  await click('Listo');

  expect(await screen.findByText(NETWORK)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Listo' })).toBeInTheDocument();
});

it('Página del pedido: enlace de arriba — dice «‹ Pedidos» mientras no se sabe de dónde viene', async () => {
  pageApi(reserved());
  show();

  expect(screen.getByRole('link', { name: '‹ Pedidos' })).toHaveAttribute('href', '/pedidos');
  await screen.findByText('Sandalia Mia');
});

const referrer = (value: string) => vi.spyOn(document, 'referrer', 'get').mockReturnValue(value);
const historyLength = (value: number) => Object.defineProperty(window.history, 'length', { value, configurable: true });

it('Direct link: un pagado por entregar abierto desde fuera del panel — el enlace dice «‹ Despacho» y lleva ahí', async () => {
  pageApi(order());
  show();

  const link = await screen.findByRole('link', { name: '‹ Despacho' });

  expect(link).toHaveAttribute('href', '/despacho');
});

it('Direct link: un pedido sin pagar o ya entregado — el enlace dice «‹ Pedidos»', async () => {
  pageApi(reserved());
  show();

  expect(await screen.findByRole('link', { name: '‹ Pedidos' })).toHaveAttribute('href', '/pedidos');
});

it('From a case: abierto desde «Casos» — el enlace dice «‹ Casos» y vuelve por el historial', async () => {
  referrer(`${window.location.origin}/casos?estado=abiertos`);
  historyLength(3);
  const back = vi.spyOn(window.history, 'back').mockImplementation(() => undefined);
  pageApi(order());
  show();

  const link = await screen.findByRole('link', { name: '‹ Casos' });
  expect(link).toHaveAttribute('href', '/casos?estado=abiertos');
  fireEvent.click(link);

  expect(back).toHaveBeenCalledTimes(1);
  historyLength(1);
  vi.restoreAllMocks();
});

it('Opened in a new tab: sin página anterior en el historial — el enlace abre la pantalla en vez de volver', async () => {
  referrer(`${window.location.origin}/pedidos?grupo=pagados`);
  historyLength(1);
  const back = vi.spyOn(window.history, 'back').mockImplementation(() => undefined);
  pageApi(order());
  show();

  fireEvent.click(await screen.findByRole('link', { name: '‹ Pedidos' }));

  expect(back).not.toHaveBeenCalled();
  vi.restoreAllMocks();
});

it('Página del pedido: sigue confirmando y la lectura de 15 s ya dice «Pagado» — se va el aviso y vuelve «Cerrar con devolución»', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  let sentPay = false;
  let settled = false;
  const confirming = () => reserved({ status: 'CONFIRMING' });
  pageApi(() => (settled ? order() : sentPay ? confirming() : reserved()), {
    [PAY]: () => ((sentPay = true), { status: 202, body: confirming() }),
  });
  show();
  await confirmPayment();
  await screen.findByText('Confirmando…');
  for (let i = 0; i < 15; i += 1) await advance(2000);
  expect(screen.getByText('Sigue confirmando; revisa en un momento')).toBeInTheDocument();

  settled = true;
  await advance(15_000);

  expect(screen.queryByText('Sigue confirmando; revisa en un momento')).not.toBeInTheDocument();
  expect(await screen.findByRole('button', { name: 'Cerrar con devolución' })).toBeInTheDocument();
});
