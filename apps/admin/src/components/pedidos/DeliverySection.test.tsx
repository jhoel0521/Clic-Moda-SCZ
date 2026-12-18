import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { TextAreaField } from '../ui/textarea';
import { advance } from '../../test/clock';
import { delivered, home, line, order, pageApi, prepared, reserved, route, sent, withAddress } from './order-fixtures';
import { click, posts, show } from './order-kit';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const PUT = route('delivery', 'PUT');
const REJECTED = 'La dirección de entrega debe tener de 5 a 300 caracteres';
const area = () => screen.getByLabelText('Dirección de entrega');

async function fill(text: string) {
  await click('Agregar dirección de entrega');
  fireEvent.change(await screen.findByLabelText('Dirección de entrega'), { target: { value: text } });
  await click('Guardar');
}

it('Add the address: elige Yango, escribe la dirección y guarda — el bloque la muestra y la acción vuelve a «Listo»', async () => {
  const saved = withAddress(home(), 'Calle Sucre 123, Equipetrol');
  const calls = pageApi(home(), { [PUT]: saved });
  show();

  await fill('Calle Sucre 123, Equipetrol');

  expect(await screen.findByText('Dirección de entrega: Calle Sucre 123, Equipetrol')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Listo' })).toBeInTheDocument();
  expect(posts(calls)[0]?.body).toEqual({ deliveryMode: 'DELIVERY', address: 'Calle Sucre 123, Equipetrol' });
});

it('Address rejected: «abc» — el error va bajo el campo, conserva «abc» y el campo recibe el foco', async () => {
  const issues = [{ field: 'address', message: REJECTED }];
  pageApi(home(), { [PUT]: { status: 422, body: { message: 'Datos no válidos', issues } } });
  show();

  await fill('abc');

  expect(await screen.findByText(REJECTED)).toBeInTheDocument();
  expect(area()).toHaveValue('abc');
  expect(area()).toHaveAttribute('aria-invalid', 'true');
  expect(area()).toHaveFocus();
  expect(screen.getByRole('button', { name: 'Guardar' })).toBeEnabled();
});

it('Network error while saving: conserva lo escrito, no ofrece «Reintentar» y guardar otra vez manda lo nuevo', async () => {
  let tries = 0;
  const calls = pageApi(home(), {
    [PUT]: () => {
      if ((tries += 1) === 1) throw new TypeError('Failed to fetch');
      return withAddress(home(), 'Calle Nueva 45');
    },
  });
  show();

  await fill('Calle Vieja 12');
  expect(await screen.findByText('No se pudo guardar. Revisa la conexión')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Reintentar' })).not.toBeInTheDocument();
  expect(area()).toHaveValue('Calle Vieja 12');
  fireEvent.change(area(), { target: { value: 'Calle Nueva 45' } });
  await click('Guardar');

  expect(await screen.findByText('Dirección de entrega: Calle Nueva 45')).toBeInTheDocument();
  expect(posts(calls).at(-1)?.body).toEqual({ deliveryMode: 'DELIVERY', address: 'Calle Nueva 45' });
});

it('Edit after someone delivered: dice que ya se entregó, lee el pedido con «Entregado» y no ofrece «Cambiar»', async () => {
  let done = false;
  const base = withAddress(home(), 'Calle 1');
  const gone = withAddress(home({ deliveryStatus: 'DELIVERED', deliveredAt: '2026-12-15T19:00:00Z' }), 'Calle 1');
  const conflict = { status: 409, body: { code: 'ORDER_TRANSITION_CONFLICT', message: 'Conflicto' } };
  pageApi(() => (done ? gone : base), { [PUT]: () => ((done = true), conflict) });
  show();

  await click('Cambiar');
  fireEvent.change(await screen.findByLabelText('Dirección de entrega'), { target: { value: 'Calle Sucre 123' } });
  await click('Guardar');

  expect(await screen.findByText('Este pedido ya se entregó: no se puede cambiar la entrega')).toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'Dónde está el pedido' })).toHaveTextContent('Entregado');
  expect(screen.queryByRole('button', { name: 'Cambiar' })).not.toBeInTheDocument();
});

it('Order on the road: en camino con guía — corrige la dirección, la modalidad no se toca y se avisa por qué', async () => {
  const road = withAddress(sent({ tracking: 'TB-88123' }), 'Calle 1');
  const calls = pageApi(road, { [PUT]: withAddress(sent({ tracking: 'TB-88123' }), 'Calle 2') });
  show();

  await click('Cambiar');

  expect(screen.getByRole('radio', { name: 'Yango' })).toBeDisabled();
  expect(screen.getByRole('radio', { name: 'Recojo' })).toBeDisabled();
  expect(screen.getByText('Ya salió. Para cambiar la modalidad, vuelve un paso.')).toBeInTheDocument();
  fireEvent.change(area(), { target: { value: 'Calle 2' } });
  await click('Guardar');
  expect(await screen.findByText('Dirección de entrega: Calle 2')).toBeInTheDocument();
  expect(posts(calls)[0]?.body).toEqual({ deliveryMode: 'DELIVERY', address: 'Calle 2' });
  expect(screen.getByText('Guía: TB-88123')).toBeInTheDocument();
});

it('Terminal form: elige «Terminal» en un pedido de Ana sin quien reciba — el nombre y el teléfono ya están, falta la ciudad', async () => {
  pageApi(order());
  show();

  await click('Cambiar');
  fireEvent.click(screen.getByRole('radio', { name: 'Terminal' }));

  expect(screen.getByLabelText('Quién recibe')).toHaveValue('Ana');
  expect(screen.getByLabelText('Teléfono de quien recibe')).toHaveValue('+59171234567');
  expect(screen.getByLabelText('Ciudad')).toHaveValue('');
});

it('Delivery block before payment: un pedido apartado — muestra «Recojo» y «Cambiar», sin «Listo»; el pago sigue siendo la principal', async () => {
  pageApi(reserved());
  show();

  const block = within(await screen.findByRole('region', { name: 'Entrega' }));

  expect(block.getByText('Recojo')).toBeInTheDocument();
  expect(block.getByRole('button', { name: 'Cambiar' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Listo' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Confirmar pago' })).toHaveClass('bg-action');
});

it.each(['CANCELLED', 'REJECTED'] as const)(
  'Cancelled or rejected order: un pedido %s — no muestra el bloque «Entrega» ni «Cambiar»',
  async (status) => {
    pageApi(reserved({ status, lines: [line()] }));
    show();

    expect(await screen.findByText('Sandalia Mia')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Entrega' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cambiar' })).not.toBeInTheDocument();
  }
);

it('Delivery block: el formulario — los radios van en un grupo con leyenda y el campo lleva etiqueta y ayuda', async () => {
  pageApi(home());
  show();

  await click('Agregar dirección de entrega');

  expect(screen.getByRole('group', { name: '¿Cómo se entrega?' })).toBeInTheDocument();
  expect(screen.getByRole('radio', { name: 'Yango' })).toBeChecked();
  const hint = screen.getByText('Calle, número, zona y una referencia');
  expect(area().getAttribute('aria-describedby')).toContain(hint.id);
});

it('Delivery block: un paso ya hecho — la página no muestra quién lo marcó fuera del historial', async () => {
  pageApi({ ...prepared(), preparedBy: 'usuario-secreto' });
  show();

  expect(await screen.findByRole('region', { name: 'Entrega' })).toBeInTheDocument();
  expect(screen.queryByText(/usuario-secreto/)).not.toBeInTheDocument();
});

it('Delivery block: un pedido entregado — no ofrece «Cambiar»', async () => {
  pageApi(delivered());
  show();

  expect(await screen.findByRole('region', { name: 'Entrega' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Cambiar' })).not.toBeInTheDocument();
});

it('Writing while it refreshes: llega una lectura nueva — lo escrito y el foco no cambian', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  pageApi(() => home());
  show();

  fireEvent.click(await screen.findByRole('button', { name: 'Agregar dirección de entrega' }));
  const box = await screen.findByLabelText('Dirección de entrega');
  box.focus();
  fireEvent.change(box, { target: { value: 'Calle Sucre' } });
  await advance(15_000);

  expect(area()).toHaveValue('Calle Sucre');
  expect(area()).toHaveFocus();
});

it('TextAreaField: con error pone aria-invalid y asocia el texto del error con icono', () => {
  render(<TextAreaField label="Nota" hint="Ayuda" error="Falla" />);

  const box = screen.getByLabelText('Nota');

  expect(box).toHaveAttribute('aria-invalid', 'true');
  expect(box.getAttribute('aria-describedby')).toContain(screen.getByRole('alert').id);
});
