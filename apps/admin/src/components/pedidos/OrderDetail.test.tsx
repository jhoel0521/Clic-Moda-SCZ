import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { fakeApi, type FakeRequest } from '../../test/fake-api';
import { advance } from '../../test/clock';
import OrderDetail from './OrderDetail';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

type Raw = Record<string, unknown>;

// Lo que responde `GET /orders/:id`: el contacto del personal y el vencimiento en cada línea.
const raw = (over: Raw = {}): Raw => ({
  id: 'o12',
  number: 12,
  code: 'A-0012',
  status: 'RESERVED',
  source: 'WEB',
  totalCents: 28000,
  deliveryMode: 'PICKUP',
  attentionReason: null,
  paymentClaimedAt: null,
  contact: { customerPhone: '+59171234567', customerName: 'Ana', recipientName: null },
  lines: [
    {
      ...{ lineNo: 1, sku: 'S-37', units: 1, priceCents: 28000, productName: 'Sandalia Mia', slug: null },
      ...{ size: '37', color: 'beige', photo: null, reservationStatus: 'ACTIVE', expiresAt: '2026-12-10T18:30:00Z' },
    },
  ],
  ...over,
});

const claimed = { status: 'EXPIRED', paymentClaimedAt: '2026-12-10T10:30:00Z' };
const POST = 'POST orders/o12/confirm-payment';
const detail = (canOperate = true) =>
  render(<OrderDetail id="o12" canOperate={canOperate} onClose={() => undefined} onChanged={() => undefined} />);
const tick = async (times = 1) => {
  for (let i = 0; i < times; i += 1) await advance(2000);
};
const dialog = (name: string) => within(screen.getByRole('dialog', { name }));
const count = (calls: FakeRequest[], method: string) => calls.filter((call) => call.method === method).length;

async function confirmPayment() {
  fireEvent.click(await screen.findByRole('button', { name: 'Confirmar pago' }));
  fireEvent.click(dialog('Confirmar pago').getByRole('button', { name: 'Confirmar pago' }));
}

it('Detalle: confirmar un pedido apartado — el diálogo muestra el código y el total; 202 y después Pagado', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  let paid = false;
  fakeApi({
    'GET orders/o12': () => raw(paid ? { status: 'PAID' } : {}),
    [POST]: { status: 202, body: raw({ status: 'CONFIRMING' }) },
  });
  detail();

  fireEvent.click(await screen.findByRole('button', { name: 'Confirmar pago' }));
  expect(dialog('Confirmar pago').getByText('A-0012')).toBeInTheDocument();
  expect(dialog('Confirmar pago').getByText('Bs 280,00')).toBeInTheDocument();
  fireEvent.click(dialog('Confirmar pago').getByRole('button', { name: 'Confirmar pago' }));
  expect(await screen.findByText('Confirmando…')).toBeInTheDocument();
  paid = true;
  await tick();

  expect(await screen.findByText('Pagado')).toBeInTheDocument();
});

it('Detalle: pago confirmado al instante — 200 con Pagado, sin «Confirmando…»', async () => {
  fakeApi({ 'GET orders/o12': raw(), [POST]: raw({ status: 'PAID' }) });
  detail();

  await confirmPayment();

  expect(await screen.findByText('Pagado')).toBeInTheDocument();
  expect(screen.queryByText('Confirmando…')).not.toBeInTheDocument();
});

it('Detalle: sigue confirmando a los 30 s — deja de leer y lo dice', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  let sent = false;
  const calls = fakeApi({
    'GET orders/o12': () => raw(sent ? { status: 'CONFIRMING' } : {}),
    [POST]: () => ((sent = true), { status: 202, body: raw({ status: 'CONFIRMING' }) }),
  });
  detail();

  await confirmPayment();
  await screen.findByText('Confirmando…');
  await tick(15);

  expect(screen.getByText('Sigue confirmando; revisa en un momento')).toBeInTheDocument();
  const reads = count(calls, 'GET');
  await tick(3);
  expect(count(calls, 'GET')).toBe(reads);
});

it('Detalle: doble clic — se envía una sola petición', async () => {
  const calls = fakeApi({ 'GET orders/o12': raw(), [POST]: raw({ status: 'PAID' }) });
  detail();
  fireEvent.click(await screen.findByRole('button', { name: 'Confirmar pago' }));
  const button = dialog('Confirmar pago').getByRole('button', { name: 'Confirmar pago' });

  fireEvent.click(button);
  fireEvent.click(button);

  expect(await screen.findByText('Pagado')).toBeInTheDocument();
  expect(count(calls, 'POST')).toBe(1);
});

it('Detalle: pedido que ya no admite la acción — 409 vuelve a leer el pedido y explica', async () => {
  let reads = 0;
  const conflict = { status: 409, body: { code: 'ORDER_TRANSITION_CONFLICT', message: 'Conflicto' } };
  fakeApi({ 'GET orders/o12': () => raw(++reads > 1 ? { status: 'PAID' } : {}), [POST]: conflict });
  detail();

  await confirmPayment();

  expect(await screen.findByText('Este pedido ya no admite esa acción')).toBeInTheDocument();
  expect(await screen.findByText('Pagado')).toBeInTheDocument();
});

it('Detalle: pago tardío con el par libre — vuelve a Apartado con el aviso y se confirma otra vez', async () => {
  let status = 'EXPIRED';
  const late = raw({ status: 'RESERVED', attentionReason: 'PAYMENT_TO_CONFIRM' });
  fakeApi({
    'GET orders/o12': () => raw({ ...claimed, status }),
    [POST]: () => (status === 'EXPIRED' ? ((status = 'RESERVED'), late) : raw({ status: 'PAID' })),
  });
  detail();

  await confirmPayment();

  expect(await screen.findByText('Apartado')).toBeInTheDocument();
  expect(screen.getByText('Pago anotado: falta confirmarlo')).toBeInTheDocument();
  await confirmPayment();
  expect(await screen.findByText('Pagado')).toBeInTheDocument();
});

it('Detalle: pago tardío sin stock — sigue vencido y dice que el pago quedó anotado', async () => {
  const stuck = raw({ ...claimed, attentionReason: 'LATE_PAYMENT_NO_STOCK' });
  fakeApi({ 'GET orders/o12': raw(claimed), [POST]: stuck });
  detail();

  await confirmPayment();

  expect(await screen.findByText('El pago quedó anotado, pero ya no hay stock de ese par')).toBeInTheDocument();
  expect(screen.getByText('Venció el apartado')).toBeInTheDocument();
});

it('Detalle: vencido con el pago anotado — lleva el aviso destacado', async () => {
  fakeApi({ 'GET orders/o12': raw({ ...claimed, attentionReason: 'EXPIRED_WITH_PAYMENT' }) });
  detail();

  expect(await screen.findByText(/Venció con el pago anotado\. Toca “Confirmar pago”/)).toBeInTheDocument();
});

it('Detalle: cancelar un pedido apartado — pide confirmación y muestra Cancelado', async () => {
  const calls = fakeApi({ 'GET orders/o12': raw(), 'POST orders/o12/cancel': raw({ status: 'CANCELLED' }) });
  detail();

  fireEvent.click(await screen.findByRole('button', { name: 'Cancelar pedido' }));
  fireEvent.click(dialog('Cancelar pedido').getByRole('button', { name: 'Cancelar pedido' }));

  expect(await screen.findByText('Cancelado')).toBeInTheDocument();
  expect(count(calls, 'POST')).toBe(1);
});

it('Detalle: pedido pagado — no ofrece cancelar ni confirmar', async () => {
  fakeApi({ 'GET orders/o12': raw({ status: 'PAID' }) });
  detail();

  expect(await screen.findByText('Pagado')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Cancelar pedido' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Confirmar pago' })).not.toBeInTheDocument();
});

it('Detalle: abrir el chat — enlace a wa.me en otra pestaña con la indicación al lado', async () => {
  fakeApi({ 'GET orders/o12': raw() });
  detail();

  const link = await screen.findByRole('link', { name: /Abrir chat/ });

  expect(link).toHaveAttribute(
    'href',
    `https://wa.me/59171234567?text=${encodeURIComponent('Hola Ana, te escribimos por tu pedido A-0012')}`
  );
  expect(link).toHaveAttribute('target', '_blank');
  expect(link).toHaveAttribute('rel', 'noreferrer');
  expect(screen.getByText('Escríbele solo si ella te escribió primero')).toBeInTheDocument();
});

it('Detalle: Despacho — ve nombre, teléfono y «Abrir chat», sin «Confirmar pago» ni «Cancelar pedido»', async () => {
  fakeApi({ 'GET orders/o12': raw({ status: 'PAID' }) });
  detail(false);

  expect(await screen.findByText('Ana')).toBeInTheDocument();
  expect(screen.getByText('+59171234567')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /Abrir chat/ })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Confirmar pago' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Cancelar pedido' })).not.toBeInTheDocument();
});

it('Detalle: pedido con una línea — muestra producto, talla, color, unidades y precio', async () => {
  fakeApi({ 'GET orders/o12': raw() });
  detail();

  expect(await screen.findByText('Sandalia Mia')).toBeInTheDocument();
  expect(screen.getByText('Talla 37 · beige · 1 par')).toBeInTheDocument();
  expect(screen.getAllByText('Bs 280,00')).toHaveLength(2);
});

it('Detalle: línea sin descripción — muestra solo las unidades, sin «null»', async () => {
  const bare = {
    lineNo: 1,
    sku: 'S-37',
    units: 1,
    priceCents: 28000,
    productName: 'S-37',
    slug: null,
    size: null,
    color: null,
    photo: null,
  };
  fakeApi({ 'GET orders/o12': raw({ lines: [bare] }) });
  detail();

  expect(await screen.findByText('1 par')).toBeInTheDocument();
  expect(screen.queryByText(/null/)).not.toBeInTheDocument();
});

it('Detalle: «Confirmar pago» y «Cancelar pedido» quedan separados por al menos 16 px (gap-4)', async () => {
  fakeApi({ 'GET orders/o12': raw() });
  detail();

  const confirm = await screen.findByRole('button', { name: 'Confirmar pago' });

  expect(confirm.parentElement).toHaveClass('gap-4');
  expect(confirm.parentElement).toContainElement(screen.getByRole('button', { name: 'Cancelar pedido' }));
});

// Un pedido con el pago anotado y la venta sin aplicar: `lineOver` decide el caso de su única línea.
const baseLine = (raw() as { lines: Raw[] }).lines[0] as Raw;
const heldRaw = (lineOver: Raw = {}, over: Raw = {}): Raw =>
  raw({
    status: 'CONFIRMING',
    attentionReason: 'SALE_NOT_APPLIED',
    paymentClaimedAt: '2026-12-10T10:30:00Z',
    lines: [{ ...baseLine, reservationStatus: 'FROZEN', ...lineOver }],
    ...over,
  });
const FAILED = 'la venta no se pudo descontar del inventario. No le des el par a la clienta.';
const PENDING = 'La venta se sigue intentando: no le des el par a la clienta todavía y espera.';
const cancelOrder = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'Cancelar pedido' }));
  return dialog('Cancelar pedido');
};

it('Detalle: pago anotado con la venta sin aplicar — aviso de la venta fallida y «Cancelar pedido» como única acción', async () => {
  fakeApi({ 'GET orders/o12': heldRaw({ saleFailed: true }) });
  detail();

  expect(await screen.findByText(new RegExp(FAILED))).toBeInTheDocument();
  expect(screen.getByText('La venta no se descontó del inventario')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Cancelar pedido' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Confirmar pago' })).not.toBeInTheDocument();
  expect(screen.queryByText('Confirmando…')).not.toBeInTheDocument();
});

it('Detalle: confirmando sin motivo — dice que se está confirmando, sin aviso ni acciones', async () => {
  fakeApi({ 'GET orders/o12': raw({ status: 'CONFIRMING' }) });
  detail();

  expect(await screen.findByText('Pago recibido, lo estamos confirmando')).toBeInTheDocument();
  expect(screen.queryByText('Confirmando…')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Confirmar pago|Cancelar pedido/ })).not.toBeInTheDocument();
  expect(screen.queryByText(/El pago está anotado/)).not.toBeInTheDocument();
});

it('Detalle: el caso aparece mientras confirma — deja «Confirmando…» y ofrece cancelar sin cerrar el detalle', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  let sent = false;
  fakeApi({
    'GET orders/o12': () => (sent ? heldRaw({ saleFailed: true }) : raw()),
    [POST]: () => ((sent = true), { status: 202, body: raw({ status: 'CONFIRMING' }) }),
  });
  detail();
  await confirmPayment();
  expect(await screen.findByText('Confirmando…')).toBeInTheDocument();

  await tick();

  expect(screen.queryByText('Confirmando…')).not.toBeInTheDocument();
  expect(screen.getByText(new RegExp(FAILED))).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Cancelar pedido' })).toBeInTheDocument();
  expect(screen.getByRole('dialog', { name: 'Detalle del pedido' })).toBeInTheDocument();
});

it('Detalle: la venta se sigue intentando — muestra el aviso y no ofrece «Cancelar pedido»', async () => {
  fakeApi({ 'GET orders/o12': heldRaw({ salePending: true }) });
  detail();

  expect(await screen.findByText(new RegExp(PENDING))).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Cancelar pedido' })).not.toBeInTheDocument();
});

it('Detalle: la venta no llegó al inventario — pide reenviarla al Gerente y ofrece cancelar', async () => {
  fakeApi({ 'GET orders/o12': heldRaw() });
  detail();

  expect(
    await screen.findByText(/la venta no llegó al inventario\. .* Pide al Gerente que reenvíe la venta/)
  ).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Cancelar pedido' })).toBeInTheDocument();
});

it('Detalle: cancelar y la API responde 409 con la venta en curso — avisa que espere', async () => {
  let reads = 0;
  const conflict = { status: 409, body: { code: 'SALE_IN_PROGRESS', message: 'La venta se sigue intentando' } };
  fakeApi({
    'GET orders/o12': () => heldRaw(++reads > 1 ? { salePending: true } : { saleFailed: true }),
    'POST orders/o12/cancel': conflict,
  });
  detail();

  fireEvent.click((await cancelOrder()).getByRole('button', { name: 'Cancelar pedido' }));

  expect(
    await screen.findByText('La venta se sigue intentando. Espera y vuelve a abrir el pedido')
  ).toBeInTheDocument();
  expect(await screen.findByText(new RegExp(PENDING))).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Cancelar pedido' })).not.toBeInTheDocument();
});

it('Detalle: cancelar con la venta fallida — el diálogo recuerda devolver el dinero y los vendidos; sale una petición', async () => {
  const sold = { ...baseLine, lineNo: 1, reservationStatus: 'SOLD' };
  const failed = { ...baseLine, lineNo: 2, reservationStatus: 'FROZEN', saleFailed: true };
  const cancelled = raw({ status: 'CANCELLED', attentionReason: 'CANCELLED_WITH_PAYMENT' });
  const calls = fakeApi({
    'GET orders/o12': heldRaw({}, { lines: [sold, failed], totalCents: 56000 }),
    'POST orders/o12/cancel': cancelled,
  });
  detail();

  const ask = await cancelOrder();
  expect(ask.getByText('A-0012')).toBeInTheDocument();
  expect(
    ask.getByText('Devuelve el dinero a la clienta. Los pares sin vender vuelven a la venta.')
  ).toBeInTheDocument();
  expect(
    ask.getByText(/Los vendidos no vuelven solos: si la clienta los devuelve, regístralos como ingreso en Inventario\./)
  ).toBeInTheDocument();
  fireEvent.click(ask.getByRole('button', { name: 'Cancelar pedido' }));

  expect(await screen.findByText('Cancelado')).toBeInTheDocument();
  expect(screen.getByText('Se canceló con el pago anotado')).toBeInTheDocument();
  expect(count(calls, 'POST')).toBe(1);
});

it('Detalle: cancelar un apartado con el pago anotado — recuerda devolver el dinero y no nombra los vendidos', async () => {
  fakeApi({
    'GET orders/o12': raw({ paymentClaimedAt: '2026-12-10T10:30:00Z', attentionReason: 'PAYMENT_TO_CONFIRM' }),
  });
  detail();

  const ask = await cancelOrder();

  expect(
    ask.getByText('Devuelve el dinero a la clienta. Los pares sin vender vuelven a la venta.')
  ).toBeInTheDocument();
  expect(ask.queryByText(/Los vendidos no vuelven solos/)).not.toBeInTheDocument();
});

it('Detalle: cancelar un apartado sin pago anotado — el diálogo no lleva texto de devolución', async () => {
  fakeApi({ 'GET orders/o12': raw() });
  detail();

  const ask = await cancelOrder();

  expect(ask.queryByText(/Devuelve el dinero/)).not.toBeInTheDocument();
});

it('Detalle: Despacho abre el pedido pagado — ve el bloque «Entrega» con su acción, además del chat', async () => {
  fakeApi({ 'GET orders/o12': raw({ status: 'PAID', deliveryStatus: 'PENDING' }) });
  detail(false);

  expect(await screen.findByRole('heading', { name: 'Entrega' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Marcar preparado' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /Abrir chat/ })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Confirmar pago|Cancelar pedido/ })).not.toBeInTheDocument();
});

it('Detalle: pedido apartado — el bloque «Entrega» muestra la modalidad y «Editar entrega»; la acción principal es el pago', async () => {
  fakeApi({ 'GET orders/o12': raw() });
  detail();

  const block = within(await screen.findByRole('region', { name: 'Entrega' }));

  expect(block.getByText('Recojo en el showroom')).toBeInTheDocument();
  expect(block.getByRole('button', { name: 'Editar entrega' })).toBeInTheDocument();
  expect(block.queryByRole('button', { name: 'Marcar preparado' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Confirmar pago' })).toHaveClass('bg-action');
});

it('Detalle: pedido pagado — la acción del bloque es el único botón principal y va antes del chat', async () => {
  fakeApi({ 'GET orders/o12': raw({ status: 'PAID' }) });
  detail();

  const mark = await screen.findByRole('button', { name: 'Marcar preparado' });
  const primary = screen.getAllByRole('button').filter((item) => item.classList.contains('bg-action'));

  expect(primary).toEqual([mark]);
  const chat = screen.getByRole('link', { name: /Abrir chat/ });
  expect(mark.compareDocumentPosition(chat) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it('Detalle: pedido cancelado — no ofrece «Editar entrega»', async () => {
  fakeApi({ 'GET orders/o12': raw({ status: 'CANCELLED' }) });
  detail();

  expect(await screen.findByText('Cancelado')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Editar entrega' })).not.toBeInTheDocument();
});
