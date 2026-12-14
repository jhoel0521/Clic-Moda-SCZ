import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { fakeApi, type FakeRequest } from '../test/fake-api';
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
  for (let i = 0; i < times; i += 1) await act(async () => vi.advanceTimersByTime(2000));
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

it('Detalle: Despacho — ve nombre, teléfono y «Abrir chat», sin acciones', async () => {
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
