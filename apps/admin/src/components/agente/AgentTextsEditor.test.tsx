import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { AgentText } from '../../lib/agent';
import { fakeApi, type FakeRequest } from '../../test/fake-api';
import AgentTextsEditor from './AgentTextsEditor';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const text = (key: AgentText['key'], over: Partial<AgentText> = {}): AgentText => ({
  key,
  body: `Texto genérico de ${key}`,
  isDefault: true,
  updatedAt: null,
  ...over,
});

const ALL = (): AgentText[] =>
  (['ENVIOS', 'PAGOS', 'CAMBIOS', 'TALLAS', 'HORARIOS', 'DIRECCION'] as const).map((key) => text(key));

function start(items: AgentText[] = ALL(), routes: Record<string, unknown> = {}) {
  const calls = fakeApi({ 'GET agent/texts': { items }, ...routes });
  render(<AgentTextsEditor />);
  return calls;
}

// Hace que el PUT espere a `gate` antes de responder con `saved`; el resto de las llamadas siguen de mentira.
function holdSave(gate: Promise<void>, saved: AgentText): void {
  const real = fetch;
  const slow = async (url: string, init?: RequestInit) => {
    if (init?.method !== 'PUT') return real(url, init);
    await gate;
    return new Response(JSON.stringify(saved));
  };
  vi.stubGlobal('fetch', vi.fn(slow));
}

const puts = (calls: FakeRequest[]) => calls.filter((c) => c.method === 'PUT');
const form = (label: string) => screen.getByLabelText(label).closest('form') as HTMLFormElement;

it('AT Edit from the screen — un formulario por texto con su etiqueta y «Texto genérico»', async () => {
  start();

  for (const label of ['Envíos', 'Pagos', 'Cambios', 'Guía de tallas', 'Horarios', 'Dirección']) {
    expect(await screen.findByLabelText(label)).toBeInTheDocument();
  }
  expect(screen.getAllByText(/Texto genérico ·/)).toHaveLength(6);
  expect(screen.queryByRole('button', { name: 'Volver al genérico' })).not.toBeInTheDocument();
});

it('el contador de caracteres sigue lo escrito', async () => {
  start();
  const area = await screen.findByLabelText('Horarios');

  fireEvent.change(area, { target: { value: 'Lunes a sábado de 10 a 19' } });

  expect(within(form('Horarios')).getByText(/25 de 4000 caracteres/)).toBeInTheDocument();
});

it('AT Edit from the screen — «Guardar» se desactiva mientras guarda, anuncia «Guardado» y el texto dice «Texto del negocio»', async () => {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => (release = resolve));
  start();
  const area = await screen.findByLabelText('Horarios');
  holdSave(gate, text('HORARIOS', { body: 'Lunes a sábado', isDefault: false, updatedAt: '2026-12-15T14:00:00Z' }));

  fireEvent.change(area, { target: { value: 'Lunes a sábado' } });
  const save = within(form('Horarios')).getByRole('button', { name: 'Guardar' });
  fireEvent.click(save);

  expect(await within(form('Horarios')).findByRole('button', { name: 'Guardando…' })).toBeDisabled();
  release();
  expect(await within(form('Horarios')).findByText('Guardado')).toBeInTheDocument();
  expect(within(form('Horarios')).getByText(/Texto del negocio ·/)).toBeInTheDocument();
});

it('guardar manda el cuerpo a PUT agent/texts/<clave>', async () => {
  const saved = text('PAGOS', { body: 'Cuenta 123', isDefault: false });
  const calls = start(ALL(), { 'PUT agent/texts/PAGOS': saved });
  fireEvent.change(await screen.findByLabelText('Pagos'), { target: { value: 'Cuenta 123' } });

  fireEvent.click(within(form('Pagos')).getByRole('button', { name: 'Guardar' }));

  await waitFor(() => expect(puts(calls)).toHaveLength(1));
  expect(puts(calls)[0]?.body).toEqual({ body: 'Cuenta 123' });
});

it('AT Text too long — un 422 va bajo el campo y el texto se conserva', async () => {
  const issues = [{ field: 'body', message: 'El texto no puede pasar de 4000 caracteres' }];
  const reply = {
    status: 422,
    body: { statusCode: 422, error: 'FIELD_VALIDATION', message: 'Hay campos inválidos', issues },
  };
  start(ALL(), { 'PUT agent/texts/ENVIOS': reply });
  const area = await screen.findByLabelText('Envíos');
  fireEvent.change(area, { target: { value: 'Texto largo' } });

  fireEvent.click(within(form('Envíos')).getByRole('button', { name: 'Guardar' }));

  expect(await screen.findByText('El texto no puede pasar de 4000 caracteres')).toBeInTheDocument();
  expect(area).toHaveAttribute('aria-invalid', 'true');
  expect(area).toHaveValue('Texto largo');
});

it('AT Back to generic — «Volver al genérico» pide confirmación y llama a DELETE', async () => {
  const items = ALL().map((t) =>
    t.key === 'HORARIOS' ? text('HORARIOS', { body: 'Mi horario', isDefault: false }) : t
  );
  const calls = start(items, { 'DELETE agent/texts/HORARIOS': text('HORARIOS') });
  fireEvent.click(await screen.findByRole('button', { name: 'Volver al genérico' }));

  const dialog = await screen.findByRole('dialog', { name: /Volver al texto genérico/ });
  expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Volver al genérico' }));

  await waitFor(() => expect(screen.getByLabelText('Horarios')).toHaveValue('Texto genérico de HORARIOS'));
  expect(calls.filter((c) => c.method === 'DELETE')).toHaveLength(1);
  expect(within(form('Horarios')).getByText(/Texto genérico ·/)).toBeInTheDocument();
});

it('error de red al leer — «Reintentar» vuelve a pedir los textos', async () => {
  let failing = true;
  start(ALL(), {
    'GET agent/texts': () => (failing ? { status: 500, body: { message: 'No se pudo cargar' } } : { items: ALL() }),
  });
  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo cargar');

  failing = false;
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));

  expect(await screen.findByLabelText('Envíos')).toBeInTheDocument();
});
