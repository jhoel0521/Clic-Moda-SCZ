import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import type { Order } from '../../lib/orders';
import { fakeApi, type FakeRequest } from '../../test/fake-api';
import DeliveryBlock from './DeliveryBlock';
import { TextAreaField } from '../ui/textarea';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const paid = (over: Partial<Order> = {}): Order => ({
  id: 'o12',
  number: 12,
  code: 'A-0012',
  status: 'PAID',
  source: 'WEB',
  totalCents: 28000,
  deliveryMode: 'PICKUP',
  createdAt: '2026-12-15T10:00:00Z',
  expiresAt: null,
  attentionReason: null,
  paymentClaimedAt: null,
  paidAt: '2026-12-15T13:00:00Z',
  deliveryStatus: 'PENDING',
  preparedAt: null,
  deliveredAt: null,
  contact: { phone: '+59171234567', name: 'Ana', recipientName: null, deliveryAddress: null },
  lines: [],
  ...over,
});

const home = (over: Partial<Order> = {}) => paid({ deliveryMode: 'DELIVERY', ...over });
const withAddress = (order: Order, deliveryAddress: string): Order => ({
  ...order,
  contact: { ...order.contact, deliveryAddress },
});
const prepared = () => paid({ deliveryStatus: 'PREPARED', preparedAt: '2026-12-15T14:00:00Z' });
const delivered = () => paid({ deliveryStatus: 'DELIVERED', deliveredAt: '2026-12-15T19:00:00Z' });

function Harness({ initial, canOperate = true }: { initial: Order; canOperate?: boolean }) {
  const [order, setOrder] = useState(initial);
  return <DeliveryBlock order={order} canOperate={canOperate} setOrder={setOrder} onChanged={() => undefined} />;
}

const show = (initial: Order, canOperate = true) => render(<Harness initial={initial} canOperate={canOperate} />);
const button = (name: string) => screen.getByRole('button', { name });
const posts = (calls: FakeRequest[]) => calls.filter((call) => call.method !== 'GET');
const ASK = '¿Ana ya recibió el pedido A-0012?';

it('Entrega: marcar preparado desde el teléfono — anuncia el paso y el foco pasa a «Marcar entregado»', async () => {
  fakeApi({ 'POST orders/o12/prepared': prepared() });
  show(paid());

  fireEvent.click(button('Marcar preparado'));

  expect(await screen.findByText('Preparado')).toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent('Pedido A-0012 preparado');
  expect(button('Marcar entregado')).toHaveFocus();
});

it('Entrega: marcar entregado — pide confirmación con el nombre y, al aceptar, deja la hora y ninguna acción', async () => {
  const calls = fakeApi({ 'POST orders/o12/delivered': delivered() });
  show(prepared());

  fireEvent.click(button('Marcar entregado'));
  const ask = within(screen.getByRole('dialog', { name: ASK }));
  expect(ask.getByText('Márcalo cuando el pedido esté en sus manos, también si va a domicilio.')).toBeInTheDocument();
  expect(ask.getByRole('button', { name: 'Volver' })).toBeInTheDocument();
  fireEvent.click(ask.getByRole('button', { name: 'Marcar entregado' }));

  expect(await screen.findByText('Entregado el 15/12, 15:00')).toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent('Pedido A-0012 entregado');
  expect(screen.queryByRole('button', { name: 'Marcar entregado' })).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Volver a Preparados' })).toHaveAttribute(
    'href',
    expect.stringContaining('entrega=preparados')
  );
  expect(posts(calls)).toHaveLength(1);
});

it('Entrega: quien recibe tiene nombre — el diálogo pregunta por él', () => {
  const luis = { ...prepared().contact, recipientName: 'Luis' };
  show({ ...prepared(), contact: luis });

  fireEvent.click(button('Marcar entregado'));

  expect(screen.getByRole('dialog', { name: '¿Luis ya recibió el pedido A-0012?' })).toBeInTheDocument();
});

it('Entrega: «Volver» en el diálogo — no envía nada y el foco vuelve a «Marcar entregado»', () => {
  const calls = fakeApi({});
  show(prepared());

  fireEvent.click(button('Marcar entregado'));
  fireEvent.click(within(screen.getByRole('dialog', { name: ASK })).getByRole('button', { name: 'Volver' }));

  expect(calls).toHaveLength(0);
  expect(screen.getByText('Preparado')).toBeInTheDocument();
  expect(button('Marcar entregado')).toHaveFocus();
});

it('Entrega: a domicilio sin dirección — dice que falta y la acción principal es agregarla', () => {
  show(home());

  expect(screen.getByText('Falta la dirección de entrega. Pídela por el chat.')).toBeInTheDocument();
  expect(button('Agregar dirección de entrega')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Marcar preparado' })).not.toBeInTheDocument();
});

it('Entrega: doble toque en «Marcar preparado» — una sola petición y «Guardando…» hasta la respuesta', async () => {
  const calls = fakeApi({ 'POST orders/o12/prepared': prepared() });
  show(paid());
  const mark = button('Marcar preparado');

  fireEvent.click(mark);
  fireEvent.click(mark);

  expect(mark).toHaveTextContent('Guardando…');
  expect(await screen.findByText('Preparado')).toBeInTheDocument();
  expect(posts(calls)).toHaveLength(1);
});

async function fillAddress(text: string) {
  fireEvent.click(button('Agregar dirección de entrega'));
  fireEvent.change(await screen.findByLabelText('Dirección de entrega'), { target: { value: text } });
  fireEvent.click(button('Guardar'));
}

it('Entrega: agregar la dirección — la guarda y la acción vuelve a «Marcar preparado»', async () => {
  const saved = withAddress(home(), 'Calle Sucre 123, Equipetrol');
  const calls = fakeApi({ 'PUT orders/o12/delivery': saved });
  show(home());

  await fillAddress('Calle Sucre 123, Equipetrol');

  expect(await screen.findByText('Dirección de entrega: Calle Sucre 123, Equipetrol')).toBeInTheDocument();
  expect(button('Marcar preparado')).toBeInTheDocument();
  expect(calls[0]?.body).toEqual({ deliveryMode: 'DELIVERY', address: 'Calle Sucre 123, Equipetrol' });
});

it('Entrega: dirección rechazada — el error va bajo el campo, conserva lo escrito y recibe el foco', async () => {
  const message = 'La dirección de entrega debe tener de 5 a 300 caracteres';
  const issues = [{ field: 'address', message }];
  fakeApi({ 'PUT orders/o12/delivery': { status: 422, body: { message: 'Datos no válidos', issues } } });
  show(home());

  await fillAddress('abc');

  expect(await screen.findByText(message)).toBeInTheDocument();
  const area = screen.getByLabelText('Dirección de entrega');
  expect(area).toHaveValue('abc');
  expect(area).toHaveAttribute('aria-invalid', 'true');
  expect(area).toHaveFocus();
  expect(button('Guardar')).toBeEnabled();
});

it('Entrega: sin conexión al marcar — dice que revises la conexión, ofrece «Reintentar» y el paso no cambia', async () => {
  const fetchMock = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')));
  vi.stubGlobal('fetch', fetchMock);
  show(paid());

  fireEvent.click(button('Marcar preparado'));

  expect(await screen.findByText('No se pudo guardar. Revisa la conexión')).toBeInTheDocument();
  expect(button('Reintentar')).toBeInTheDocument();
  expect(button('Marcar preparado')).toBeEnabled();
  fireEvent.click(button('Reintentar'));
  await screen.findByText('No se pudo guardar. Revisa la conexión');
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it('Entrega: alguien entregó mientras ella escribía — dice el motivo, lee el pedido y ya no ofrece editar', async () => {
  const conflict = { status: 409, body: { code: 'ORDER_TRANSITION_CONFLICT', message: 'Conflicto' } };
  fakeApi({ 'PUT orders/o12/delivery': conflict, 'GET orders/o12': delivered() });
  show(home());

  await fillAddress('Calle Sucre 123, Equipetrol');

  expect(await screen.findByText('Este pedido ya se entregó: no se puede cambiar la entrega')).toBeInTheDocument();
  expect(screen.getByText('Entregado el 15/12, 15:00')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Editar entrega' })).not.toBeInTheDocument();
});

it('Entrega: el formulario — los radios van en un grupo con leyenda y el campo lleva etiqueta y ayuda', () => {
  show(home());

  fireEvent.click(button('Agregar dirección de entrega'));

  expect(screen.getByRole('group', { name: '¿Cómo se entrega?' })).toBeInTheDocument();
  expect(screen.getByRole('radio', { name: 'A domicilio' })).toBeChecked();
  const area = screen.getByLabelText('Dirección de entrega');
  const hint = screen.getByText('Calle, número, zona y una referencia');
  expect(area.getAttribute('aria-describedby')).toContain(hint.id);
});

it('Entrega: el bloque no muestra a la persona que marcó el paso', () => {
  const marked = { ...prepared(), preparedBy: 'usuario-secreto' } as Order;
  show(marked);

  expect(screen.queryByText(/usuario-secreto/)).not.toBeInTheDocument();
  expect(screen.getByText('Preparado')).toBeInTheDocument();
});

it('Entrega: antes del pago — muestra la modalidad y «Editar entrega», sin acción principal', () => {
  show(paid({ status: 'RESERVED' }));

  expect(screen.getByText('Recojo en el showroom')).toBeInTheDocument();
  expect(button('Editar entrega')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Marcar|Agregar/ })).not.toBeInTheDocument();
});

it('Entrega: pedido cancelado o antes del pago sin operar — no se muestra el bloque', () => {
  const { container } = show(paid({ status: 'CANCELLED' }));
  expect(container).toBeEmptyDOMElement();
  cleanup();

  const other = show(paid({ status: 'RESERVED' }), false);
  expect(other.container).toBeEmptyDOMElement();
});

it('TextAreaField: con error pone aria-invalid y asocia el texto del error con icono', () => {
  render(<TextAreaField label="Nota" hint="Ayuda" error="Falla" />);

  const area = screen.getByLabelText('Nota');

  expect(area).toHaveAttribute('aria-invalid', 'true');
  expect(area.getAttribute('aria-describedby')).toContain(screen.getByRole('alert').id);
});
