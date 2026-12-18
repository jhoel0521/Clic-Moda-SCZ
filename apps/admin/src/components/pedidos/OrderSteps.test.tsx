import { cleanup, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { advance } from '../../test/clock';
import { HISTORY, home, order, pageApi, prepared, withAddress } from './order-fixtures';
import { show, steps } from './order-kit';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const names = () =>
  steps()
    .getAllByRole('listitem')
    .map((item) => item.textContent);

it('Pickup steps: un recojo listo — tres pasos, «Pagado», «Listo» y «Entregado», con «Listo» marcado', async () => {
  pageApi(prepared());
  show();

  await screen.findByRole('region', { name: 'Dónde está el pedido' });

  expect(names()).toEqual(['Pagado', 'Listo', 'Entregado']);
  expect(steps().getByText('Listo').closest('li')).toHaveAttribute('aria-current', 'step');
});

it('Pickup steps: a domicilio hay un paso más, «En camino»', async () => {
  pageApi(withAddress(home(), 'Calle Sucre 123'));
  show();

  await screen.findByRole('region', { name: 'Dónde está el pedido' });

  expect(names()).toEqual(['Pagado', 'Listo', 'En camino', 'Entregado']);
});

it('Closed before it was packed: cerrado con devolución por preparar — solo «Pagado» y «Cerrado con devolución»', async () => {
  pageApi(order({ deliveryStatus: 'RETURNED', returnedAt: '2026-12-16T10:00:00Z', returnReason: 'NOT_DELIVERED' }));
  show();

  await screen.findByRole('region', { name: 'Dónde está el pedido' });

  expect(names()).toEqual(['Pagado', 'Cerrado con devolución']);
});

it('Changed by someone else: Despacho marca «Listo» — a los 15 s la página muestra «Listo»', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  let marked = false;
  pageApi(() => (marked ? prepared() : order()));
  show();
  expect(await screen.findByRole('button', { name: 'Listo' })).toBeInTheDocument();

  marked = true;
  await advance(15_000);

  expect(await screen.findByRole('button', { name: 'Entregado' })).toBeInTheDocument();
  expect(steps().getByText('Listo').closest('li')).toHaveAttribute('aria-current', 'step');
});

it('Historial: cada línea dice el paso, la persona y la fecha', async () => {
  const items = [
    { kind: 'PREPARED', detail: null, at: '2026-12-15T14:00:00Z', by: 'Despacho' },
    { kind: 'PAID', detail: null, at: '2026-12-15T13:00:00Z', by: 'Atención' },
  ];
  pageApi(prepared(), { [HISTORY]: { items } });
  show();

  const list = await screen.findByRole('heading', { name: 'Historial' });

  expect(list).toBeInTheDocument();
  expect(screen.getByText(/· Despacho/)).toBeInTheDocument();
  expect(screen.getByText(/· Atención/)).toBeInTheDocument();
  expect(screen.getAllByText(/10:00/).length).toBeGreaterThan(0);
});
