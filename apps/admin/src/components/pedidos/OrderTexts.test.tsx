import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { order, pageApi, reserved, route, sent } from './order-fixtures';
import { click, posts, show } from './order-kit';
import { trackingLink } from './OrderTexts';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// Un https con usuario y clave inventados; se arma con URL para no dejar credenciales escritas en el repositorio.
const withLogin = (address: string, user: string, key: string) =>
  Object.assign(new URL(address), { username: user, password: key }).href;
const loginLink = withLogin('https://rastreo.example.com/', 'user', 'pass');
const loginGuide = withLogin('https://example.com/x', 'user', 'clave');

const terminal = (over = {}) =>
  sent({ deliveryMode: 'TERMINAL', contact: { ...sent().contact, city: 'Cochabamba' }, ...over });

it('trackingLink: solo https sin usuario ni clave es un enlace; lo demás es texto', () => {
  const url = 'https://rastreo.example.com/ab';

  expect(trackingLink(url)).toEqual({ href: url, host: 'rastreo.example.com' });
  expect(trackingLink('http://rastreo.example.com')).toBeNull();
  expect(trackingLink('javascript:alert(1)')).toBeNull();
  expect(trackingLink(loginLink)).toBeNull();
  expect(trackingLink('TB-88123')).toBeNull();
});

it('Waybill number: escribe «TB-88123» en un pedido de terminal en camino y guarda — la página muestra «Guía: TB-88123»', async () => {
  const calls = pageApi(terminal(), { [route('tracking', 'PUT')]: terminal({ tracking: 'TB-88123' }) });
  show();

  await click('Agregar guía o enlace');
  fireEvent.change(screen.getByLabelText('Guía o enlace del envío'), { target: { value: 'TB-88123' } });
  await click('Guardar');

  expect(await screen.findByText('Guía: TB-88123')).toBeInTheDocument();
  expect(posts(calls)[0]?.body).toEqual({ tracking: 'TB-88123' });
  expect(screen.getByRole('button', { name: 'Cambiar la guía' })).toHaveFocus();
});

it('Waybill number: un enlace https válido — se muestra con el nombre del sitio y rel seguro', async () => {
  pageApi(terminal({ tracking: 'https://rastreo.example.com/ab' }));
  show();

  const link = await screen.findByRole('link', { name: 'rastreo.example.com' });

  expect(link).toHaveAttribute('href', 'https://rastreo.example.com/ab');
  expect(link).toHaveAttribute('rel', 'noopener noreferrer');
});

it('Unsafe link: `javascript:` y https con usuario y clave — los dos se muestran como texto, sin enlace', async () => {
  pageApi(terminal({ tracking: 'javascript:alert(1)' }));
  show();
  expect(await screen.findByText('Guía: javascript:alert(1)')).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: /alert/ })).not.toBeInTheDocument();
  cleanup();

  pageApi(terminal({ tracking: loginGuide }));
  show();
  expect(await screen.findByText(`Guía: ${loginGuide}`)).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: /example/ })).not.toBeInTheDocument();
});

it('Note and tracking: un error al guardar la nota — conserva lo escrito y lo dice', async () => {
  const issues = [{ field: 'note', message: 'La nota no puede pasar de 300 letras' }];
  pageApi(order(), { [route('note', 'PUT')]: { status: 422, body: { message: 'Datos no válidos', issues } } });
  show();

  await click('Agregar nota');
  fireEvent.change(screen.getByLabelText('Nota para el almacén'), { target: { value: 'Llamar antes' } });
  await click('Guardar');

  expect(await screen.findByText('Datos no válidos')).toBeInTheDocument();
  expect(screen.getByLabelText('Nota para el almacén')).toHaveValue('Llamar antes');
});

it('Note and tracking: sin conexión al guardar la nota — conserva lo escrito', async () => {
  pageApi(order(), {
    [route('note', 'PUT')]: () => {
      throw new TypeError('Failed to fetch');
    },
  });
  show();

  await click('Agregar nota');
  fireEvent.change(screen.getByLabelText('Nota para el almacén'), { target: { value: 'Llamar antes' } });
  await click('Guardar');

  expect(await screen.findByText('No se pudo guardar. Revisa la conexión')).toBeInTheDocument();
  expect(screen.getByLabelText('Nota para el almacén')).toHaveValue('Llamar antes');

  await click('Descartar');
  await click('Agregar nota');
  expect(screen.queryByText('No se pudo guardar. Revisa la conexión')).not.toBeInTheDocument();
});

it('Note and tracking: agregar una nota — se guarda con aviso, junto a «No escribas teléfonos ni cuentas»', async () => {
  const calls = pageApi(order(), { [route('note', 'PUT')]: order({ note: 'Llamar antes' }) });
  show();

  await click('Agregar nota');
  expect(screen.getAllByText('No escribas teléfonos ni cuentas').length).toBeGreaterThan(0);
  fireEvent.change(screen.getByLabelText('Nota para el almacén'), { target: { value: 'Llamar antes' } });
  await click('Guardar');

  expect(await screen.findByText('Nota: Llamar antes')).toBeInTheDocument();
  expect(screen.getByText('Nota guardada')).toBeInTheDocument();
  expect(posts(calls)[0]?.body).toEqual({ note: 'Llamar antes' });
});

it('Note and tracking: la nota se escribe en cualquier momento — también en un pedido cancelado', async () => {
  pageApi(reserved({ status: 'CANCELLED' }));
  show();

  expect(await screen.findByRole('button', { name: 'Agregar nota' })).toBeInTheDocument();
});

it('Note and tracking: la guía no se ofrece en un recojo ni antes de salir', async () => {
  pageApi(order());
  show();

  expect(await screen.findByRole('button', { name: 'Agregar nota' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Agregar guía o enlace' })).not.toBeInTheDocument();
});

it('Note and tracking: vaciar la nota la borra — se envía nulo', async () => {
  const calls = pageApi(order({ note: 'Llamar antes' }), { [route('note', 'PUT')]: order() });
  show();

  await click('Cambiar la nota');
  fireEvent.change(screen.getByLabelText('Nota para el almacén'), { target: { value: '' } });
  await click('Guardar');

  expect(await screen.findByRole('button', { name: 'Agregar nota' })).toBeInTheDocument();
  expect(posts(calls)[0]?.body).toEqual({ note: null });
});
