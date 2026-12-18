import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { HISTORY, order, pageApi, prepared, route } from './order-fixtures';
import { click, posts, show } from './order-kit';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const PROBLEM = { kind: 'PAIR_MISSING', note: null, at: '2026-12-15T16:00:00Z' } as const;
const NOTE = { ...PROBLEM, note: 'No está en el estante' };
const who = { kind: 'PROBLEM', detail: 'PAIR_MISSING', at: PROBLEM.at, by: 'Despacho' };

it('The pair is not on the shelf: elige «El par no aparece» — la página lo dice, no ofrece «Listo» y ofrece «Ya se resolvió»', async () => {
  const calls = pageApi(order(), { [route('problem')]: order({ problem: PROBLEM }) });
  show();

  await click('Tengo un problema');
  fireEvent.click(screen.getByRole('radio', { name: 'El par no aparece' }));
  await click('Anotar problema');

  expect(await screen.findByRole('button', { name: 'Ya se resolvió' })).toHaveFocus();
  expect(screen.getByText('El par no aparece')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Listo' })).not.toBeInTheDocument();
  expect(posts(calls)[0]?.body).toEqual({ kind: 'PAIR_MISSING' });
});

it('The pair is not on the shelf: ofrece los cuatro tipos y una nota', async () => {
  pageApi(order());
  show();

  await click('Tengo un problema');

  for (const name of ['El par no aparece', 'El par está dañado', 'No lo recibieron', 'Otro']) {
    expect(screen.getByRole('radio', { name })).toBeInTheDocument();
  }
  expect(screen.getByLabelText('Nota')).toBeInTheDocument();
});

it('The pair is not on the shelf: la nota se envía junto al tipo', async () => {
  const calls = pageApi(order(), { [route('problem')]: order({ problem: NOTE }) });
  show();

  await click('Tengo un problema');
  fireEvent.click(screen.getByRole('radio', { name: 'El par no aparece' }));
  fireEvent.change(screen.getByLabelText('Nota'), { target: { value: 'No está en el estante' } });
  await click('Anotar problema');

  expect(await screen.findByText('El par no aparece. No está en el estante')).toBeInTheDocument();
  expect(posts(calls)[0]?.body).toEqual({ kind: 'PAIR_MISSING', note: 'No está en el estante' });
  expect(screen.getByRole('button', { name: 'Ya se resolvió' })).toBeInTheDocument();
});

it('The pair is not on the shelf: «Otro» sin nota — pide escribirla y no envía nada', async () => {
  const calls = pageApi(order());
  show();

  await click('Tengo un problema');
  fireEvent.click(screen.getByRole('radio', { name: 'Otro' }));
  await click('Anotar problema');

  expect(await screen.findByText('Escribe qué pasó')).toBeInTheDocument();
  expect(posts(calls)).toHaveLength(0);
});

it('The pair is not on the shelf: sin tipo — pide elegirlo y no envía nada', async () => {
  const calls = pageApi(order());
  show();

  await click('Tengo un problema');
  await click('Anotar problema');

  expect(await screen.findByText('Elige qué pasó')).toBeInTheDocument();
  expect(posts(calls)).toHaveLength(0);
});

it('The pair is not on the shelf: con el problema abierto — dice quién y cuándo y sugiere cerrar con devolución a quien opera', async () => {
  pageApi(order({ problem: PROBLEM }), { [HISTORY]: { items: [who] } });
  show();

  expect(await screen.findByText(/Lo anotó Despacho/)).toBeInTheDocument();
  expect(screen.getByText('Ofrece otro par por el chat o cierra el pedido con devolución.')).toBeInTheDocument();
});

it('The pair is not on the shelf: Despacho — la sugerencia es solo ofrecer otro par por el chat', async () => {
  pageApi(order({ problem: PROBLEM }), { [HISTORY]: { items: [who] } });
  show(false);

  expect(await screen.findByText('Ofrece otro par por el chat.')).toBeInTheDocument();
  expect(screen.queryByText(/cierra el pedido con devolución/)).not.toBeInTheDocument();
});

it('The pair is not on the shelf: con un problema abierto no se ofrece «Tengo un problema» otra vez', async () => {
  pageApi(order({ problem: PROBLEM }));
  show();

  await screen.findByRole('button', { name: 'Ya se resolvió' });

  expect(screen.queryByRole('button', { name: 'Tengo un problema' })).not.toBeInTheDocument();
});

it('Ya se resolvió: una sola petición, aviso y vuelve «Listo»', async () => {
  const calls = pageApi(order({ problem: PROBLEM }), { [route('problem/solved')]: order() });
  show();

  await click('Ya se resolvió');

  expect(await screen.findByText('Problema resuelto')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Listo' })).toBeInTheDocument();
  expect(posts(calls)).toHaveLength(1);
});

it('The pair is not on the shelf: un pedido entregado no ofrece «Tengo un problema»', async () => {
  pageApi(prepared({ deliveryStatus: 'DELIVERED', deliveredAt: '2026-12-15T19:00:00Z' }));
  show();

  expect(await screen.findByRole('region', { name: 'Entrega' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Tengo un problema' })).not.toBeInTheDocument();
});

it('The pair is not on the shelf: un 409 al anotar — la página lo dice y el formulario se cierra', async () => {
  let reads = 0;
  const conflict = { status: 409, body: { code: 'ORDER_TRANSITION_CONFLICT', message: 'Conflicto' } };
  pageApi(() => (++reads > 1 ? order({ deliveryStatus: 'DELIVERED' }) : order()), { [route('problem')]: conflict });
  show();

  await click('Tengo un problema');
  fireEvent.click(screen.getByRole('radio', { name: 'El par está dañado' }));
  await click('Anotar problema');

  expect(await screen.findByText('Este pedido ya se entregó')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Anotar problema' })).not.toBeInTheDocument();
});
