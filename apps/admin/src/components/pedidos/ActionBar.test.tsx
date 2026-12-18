import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import ActionBar, { pageAction } from './ActionBar';
import { delivered, home, order, pageApi, prepared, reserved, route } from './order-fixtures';
import { click, posts, show } from './order-kit';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('Missing address: a domicilio por preparar sin dirección — lo dice y la principal es agregarla, no «Listo»', async () => {
  pageApi(home());
  show(false);

  expect(await screen.findByText('Falta la dirección de entrega. Pídela por el chat.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Agregar dirección de entrega' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Listo' })).not.toBeInTheDocument();
});

it('Nothing left to do: un pedido entregado — no hay barra de acción', async () => {
  pageApi(delivered());
  const { container } = show();

  await screen.findByRole('region', { name: 'Entrega' });

  expect(container.querySelector('[data-action-bar]')).toBeNull();
});

it('Nothing left to do: mientras carga o no se encontró — no hay barra de acción', async () => {
  pageApi({ status: 404, body: { message: 'No existe' } });
  const { container } = show();

  expect(container.querySelector('[data-action-bar]')).toBeNull();
  expect(await screen.findByText('No encontramos este pedido')).toBeInTheDocument();
  expect(container.querySelector('[data-action-bar]')).toBeNull();
});

it('Prepare from the phone: toca «Listo» — se anuncia «Pedido A-0012 listo» y el foco pasa a «Entregado»', async () => {
  pageApi(order(), { [route('prepared')]: prepared() });
  show();

  await click('Listo');

  expect(await screen.findByText('Pedido A-0012 listo')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Entregado' })).toHaveFocus();
});

it('Deliver without a question: «Entregado» envía una sola petición, ofrece «Deshacer» y el foco pasa a la línea de pasos', async () => {
  const calls = pageApi(prepared(), { [route('delivered')]: delivered() });
  show();

  await click('Entregado');

  expect(await screen.findByText('Pedido A-0012 entregado')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Deshacer' })).toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'Dónde está el pedido' })).toHaveFocus();
  expect(posts(calls)).toHaveLength(1);
});

it('Double tap: dos toques seguidos en «Listo» — una sola petición y «Guardando…» hasta la respuesta', async () => {
  const calls = pageApi(order(), { [route('prepared')]: prepared() });
  show();
  const mark = await screen.findByRole('button', { name: 'Listo' });

  fireEvent.click(mark);
  fireEvent.click(mark);

  expect(mark).toHaveTextContent('Guardando…');
  expect(await screen.findByText('A-0012 listo')).toBeInTheDocument();
  expect(posts(calls)).toHaveLength(1);
});

it('Double tap: tras la respuesta, la acción siguiente no se acepta durante 500 ms', async () => {
  const calls = pageApi(order(), { [route('prepared')]: prepared(), [route('delivered')]: delivered() });
  show();
  await click('Listo');
  const next = await screen.findByRole('button', { name: 'Entregado' });

  fireEvent.click(next);

  expect(next).toHaveAttribute('aria-disabled', 'true');
  expect(posts(calls)).toHaveLength(1);
});

it('Undo a delivery later: un recojo entregado ofrece «Volver a Listo» y queda en ese paso', async () => {
  const calls = pageApi(delivered(), { [route('step-back')]: prepared() });
  show();

  await click('Volver a Listo');

  // Lo dice solo el mensaje breve (ya es `role="status"`): una sola región lo anuncia.
  expect(await screen.findByText('A-0012 volvió a Listo')).toBeInTheDocument();
  expect(screen.getAllByText('A-0012 volvió a Listo')).toHaveLength(1);
  expect(posts(calls)[0]?.body).toEqual({ from: 'DELIVERED', at: '2026-12-15T19:00:00Z' });
});

it('Undo a delivery later: uno a domicilio entregado — ofrece «Volver a En camino»', async () => {
  const road = home({
    deliveryStatus: 'DELIVERED',
    sentAt: '2026-12-15T15:00:00Z',
    deliveredAt: '2026-12-15T19:00:00Z',
  });
  pageApi(road);
  show();

  expect(await screen.findByRole('button', { name: 'Volver a En camino' })).toBeInTheDocument();
});

it('Undo a delivery later: uno a domicilio entregado antes de este cambio, sin hora de salida — ofrece «Volver a Listo»', async () => {
  const old = home({ deliveryStatus: 'DELIVERED', sentAt: null, deliveredAt: '2026-12-15T19:00:00Z' });
  pageApi(old);
  show();

  expect(await screen.findByRole('button', { name: 'Volver a Listo' })).toBeInTheDocument();
});

// La API con la segunda lectura del pedido retenida hasta llamar a lo que devuelve.
function holdSecondRead(): () => void {
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  const body = (value: unknown) => new Response(JSON.stringify(value), { status: 200 });
  let reads = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init: RequestInit = {}) => {
      if (init.method === 'POST') return body(prepared());
      if (String(input).endsWith('/history')) return body({ items: [] });
      reads += 1;
      if (reads === 2) await gate;
      return body(order());
    })
  );
  return () => release();
}

it('Slow reading after an action: una lectura que empezó antes de «Listo» llega después — no pisa el paso', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  const release = holdSecondRead();
  show();
  await screen.findByRole('button', { name: 'Listo' });
  const { advance, flushEffects } = await import('../../test/clock');
  await advance(15_000);

  fireEvent.click(screen.getByRole('button', { name: 'Listo' }));
  await screen.findByRole('button', { name: 'Entregado' });
  release();
  await flushEffects();
  await flushEffects();

  expect(screen.getByRole('button', { name: 'Entregado' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Listo' })).not.toBeInTheDocument();
});

it('Network error while marking: sin conexión — dice el error, ofrece «Reintentar» y el paso no cambia', async () => {
  pageApi(order(), {
    [route('prepared')]: () => {
      throw new TypeError('Failed to fetch');
    },
  });
  show();

  await click('Listo');

  expect(await screen.findByText('No se pudo guardar. Revisa la conexión')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Listo' })).toBeInTheDocument();
});

it('Network error while marking: «Reintentar» sale bien — da el aviso, ofrece «Deshacer» y lleva el foco a la acción siguiente', async () => {
  let tries = 0;
  pageApi(order(), {
    [route('prepared')]: () => {
      if ((tries += 1) === 1) throw new TypeError('Failed to fetch');
      return prepared();
    },
  });
  show();
  await click('Listo');

  await click('Reintentar');

  expect(await screen.findByText('A-0012 listo')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Deshacer' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Entregado' })).toHaveFocus();
  expect(screen.queryByText('No se pudo guardar. Revisa la conexión')).not.toBeInTheDocument();
});

it('Network error while marking: una lectura posterior muestra que sí avanzó — el aviso del fallo se va', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  let marked = false;
  pageApi(() => (marked ? prepared() : order()), {
    [route('prepared')]: () => {
      throw new TypeError('Failed to fetch');
    },
  });
  show();
  fireEvent.click(await screen.findByRole('button', { name: 'Listo' }));
  await screen.findByText('No se pudo guardar. Revisa la conexión');

  marked = true;
  const { advance } = await import('../../test/clock');
  await advance(15_000);

  expect(screen.queryByText('No se pudo guardar. Revisa la conexión')).not.toBeInTheDocument();
});

it('Double tap: el corte a los 10 s — una petición que no responde se corta y dice que revises la conexión', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  const { advance, flushEffects } = await import('../../test/clock');
  const ok = (value: unknown) => new Response(JSON.stringify(value), { status: 200 });
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string, init: RequestInit = {}) => {
      if (init.method === 'POST') {
        return new Promise<Response>((_, reject) =>
          init.signal?.addEventListener('abort', () => reject(new DOMException('', 'AbortError')))
        );
      }
      return Promise.resolve(ok(String(input).endsWith('/history') ? { items: [] } : order()));
    })
  );
  show();
  for (let i = 0; i < 6; i += 1) await flushEffects();

  fireEvent.click(screen.getByRole('button', { name: 'Listo' }));
  await advance(10_000);
  for (let i = 0; i < 6; i += 1) await flushEffects();

  expect(screen.getByText('No se pudo guardar. Revisa la conexión')).toBeInTheDocument();
});

it('pageAction: «Confirmar pago» solo para quien opera; los pasos, también para Despacho', () => {
  expect(pageAction(reserved(), true)?.label).toBe('Confirmar pago');
  expect(pageAction(reserved(), false)).toBeNull();
  expect(pageAction(order(), false)?.label).toBe('Listo');
});

it('ActionBar: sin acción no se pinta; con acción lleva data-action-bar', () => {
  const ref = createRef<HTMLButtonElement>();
  const none = render(<ActionBar action={null} saving={false} locked={false} buttonRef={ref} onAct={vi.fn()} />);
  expect(none.container).toBeEmptyDOMElement();
  none.unmount();

  const action = { kind: 'pay', label: 'Confirmar pago' } as const;
  const some = render(<ActionBar action={action} saving={false} locked={false} buttonRef={ref} onAct={vi.fn()} />);
  expect(some.container.querySelector('[data-action-bar]')).not.toBeNull();
});
