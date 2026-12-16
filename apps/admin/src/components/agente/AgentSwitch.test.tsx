import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { fakeApi, type FakeRequest } from '../../test/fake-api';
import AgentSwitch from './AgentSwitch';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const QUESTION =
  '¿Apagar el agente? Los chats que esperan respuesta pasan a personas ahora; los demás, cuando la clienta escriba';

// La forma de `GET channel/agent-switch` de la API.
const shape = (enabled: boolean) => ({ enabled, changedAt: '2026-12-15T09:00:00Z', changedBy: null });

function start(enabled: boolean) {
  const state = { enabled };
  const put = (request: FakeRequest) => {
    state.enabled = (request.body as { enabled: boolean }).enabled;
    return { ...shape(state.enabled), handedOff: 0 };
  };
  const calls = fakeApi({
    'GET channel/agent-switch': () => shape(state.enabled),
    'PUT channel/agent-switch': put,
  });
  const onChanged = vi.fn();
  render(<AgentSwitch onChanged={onChanged} />);
  return { calls, onChanged };
}

const puts = (calls: FakeRequest[]) => calls.filter((call) => call.method === 'PUT');
const toggle = async () => {
  const control = await screen.findByRole('switch', { name: 'Agente automático' });
  await waitFor(() => expect(control).toBeEnabled());
  return control;
};

it('SIM Switch the agent off — pide confirmación y, al aceptar, dice «Apagado»', async () => {
  const { calls, onChanged } = start(true);
  expect(await screen.findByText('Encendido')).toBeInTheDocument();

  fireEvent.click(await toggle());
  const dialog = await screen.findByRole('dialog', { name: QUESTION });
  expect(puts(calls)).toHaveLength(0);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Apagar el agente' }));

  expect(await screen.findByText('Apagado')).toBeInTheDocument();
  expect(puts(calls)[0]?.body).toEqual({ enabled: false });
  expect(onChanged).toHaveBeenCalledTimes(1);
});

it('Apagar y elegir «Volver» no cambia nada', async () => {
  const { calls } = start(true);

  fireEvent.click(await toggle());
  fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Volver' }));

  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(puts(calls)).toHaveLength(0);
  expect(screen.getByText('Encendido')).toBeInTheDocument();
});

it('Encender no pide confirmación', async () => {
  const { calls } = start(false);
  expect(await screen.findByText('Apagado')).toBeInTheDocument();

  fireEvent.click(await toggle());

  expect(await screen.findByText('Encendido')).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(puts(calls)[0]?.body).toEqual({ enabled: true });
});

it('Error al cargar — muestra el error con «Reintentar»', async () => {
  fakeApi({ 'GET channel/agent-switch': { status: 500, body: { message: 'No se pudo leer el interruptor' } } });
  render(<AgentSwitch />);

  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo leer el interruptor');
  expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
});
